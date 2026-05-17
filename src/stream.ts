import type * as T from './types.js'
import { isSized } from './bin.js'
import { varint } from './codec.js'
import { decode, encode } from './rw.js'

/**
 * Streaming helpers for binary protocols.
 *
 *   - {@link unframe} / {@link frame}: read or write a stream of
 *     length-prefixed records (each frame is `[length-prefix][payload]`).
 *   - {@link decodeFrom} / {@link encodeTo}: ergonomic bridges between codecs
 *     and async byte sources/sinks for single-value cases.
 *
 * All four accept either a `ReadableStream<Uint8Array>` (fetch / WHATWG) or
 * any `AsyncIterable<Uint8Array>` (Node streams, generators).
 */

export type ByteSource = AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>

export type FrameOpts = {
  /** Codec used for the per-frame length prefix. Defaults to `varint()`. */
  length?: T.Codec<number>
  /** Aborts pending reads / writes when triggered. */
  signal?: AbortSignal
}

// ---------------- Source / sink adaptors ----------------

const toIter = (s: ByteSource): AsyncIterator<Uint8Array> =>
  Symbol.asyncIterator in s
    ? (s as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]()
    : streamToIter(s as ReadableStream<Uint8Array>)

const streamToIter = (s: ReadableStream<Uint8Array>): AsyncIterator<Uint8Array> => {
  const r = s.getReader()
  return {
    async next() {
      const { done, value } = await r.read()
      return done ? { done: true, value: undefined } : { done: false, value: value! }
    },
    async return() {
      r.releaseLock()
      return { done: true, value: undefined }
    },
  }
}

// ---------------- ChunkBuffer ----------------

/**
 * Pull-based buffer over an async byte source. Holds a queue of raw chunks
 * and serves contiguous byte ranges via `exact(n)` / `hasMore()` without
 * copying when possible.
 */
class ChunkBuffer {
  private _chunks: Uint8Array[] = []
  /** Bytes already consumed from `_chunks[0]`. */
  private _headOff = 0
  private _avail = 0
  private _done = false

  constructor(
    private _src: AsyncIterator<Uint8Array>,
    private _signal?: AbortSignal,
  ) {}

  /** True if at least one byte is available now or after pulling more. */
  async hasMore(): Promise<boolean> {
    if (this._avail > 0) return true
    while (!this._done) {
      await this._pull()
      if (this._avail > 0) return true
    }
    return false
  }

  /** Returns exactly `n` bytes; throws if the source ends first. The result
   *  is a subarray when possible (zero-copy) and only allocated when bytes
   *  must be merged across chunks. */
  async exact(n: number): Promise<Uint8Array> {
    while (this._avail < n) {
      if (this._done) throw new RangeError(`stream: expected ${n} bytes, got ${this._avail} before end of stream`)
      await this._pull()
    }
    // Fast path: head chunk alone has enough.
    const head = this._chunks[0]!
    const headLeft = head.length - this._headOff
    if (headLeft >= n) {
      const out = head.subarray(this._headOff, this._headOff + n)
      this._headOff += n
      this._avail -= n
      if (this._headOff === head.length) this._dropHead()
      return out
    }
    // Merge across chunks into a fresh buffer.
    const out = new Uint8Array(n)
    let w = 0
    while (w < n) {
      const c = this._chunks[0]!
      const take = Math.min(c.length - this._headOff, n - w)
      out.set(c.subarray(this._headOff, this._headOff + take), w)
      w += take
      this._headOff += take
      this._avail -= take
      if (this._headOff === c.length) this._dropHead()
    }
    return out
  }

  private _dropHead() {
    this._chunks.shift()
    this._headOff = 0
  }

  private async _pull() {
    this._signal?.throwIfAborted()
    const { done, value } = await this._src.next()
    this._signal?.throwIfAborted()
    if (done) {
      this._done = true
      return
    }
    if (value && value.length > 0) {
      this._chunks.push(value)
      this._avail += value.length
    }
  }
}

// ---------------- Length-prefix helpers ----------------

/** Read a length value from the buffer using `lenCodec`. Sized codecs read a
 *  fixed number of bytes; unsized codecs are assumed to be varint-like
 *  (LEB128 high-bit continuation, max 5 bytes). */
const readLength = async (buf: ChunkBuffer, lenCodec: T.Codec<number>): Promise<number> => {
  if (isSized(lenCodec)) {
    const bytes = await buf.exact((lenCodec as T.Sized<number>).s)
    return decode(lenCodec, bytes)[0]
  }
  // Varint path: read up to 5 bytes, stop when high bit is clear.
  const tmp = new Uint8Array(5)
  let n = 0
  while (n < 5) {
    const [b] = await buf.exact(1)
    tmp[n++] = b!
    if ((b! & 0x80) === 0) break
  }
  return decode(lenCodec, tmp.subarray(0, n))[0]
}

// ---------------- Public API ----------------

/**
 * Read a stream of length-prefixed frames from `source`, decoding each
 * payload with `codec`. Yields values one at a time; resumable via `for await`.
 *
 * Each frame on the wire is `[length-prefix-bytes][payload-bytes]`. Any
 * trailing partial frame at end-of-stream throws `RangeError`.
 */
export async function* unframe<V>(
  codec: T.Codec<V>,
  source: ByteSource,
  opts: FrameOpts = {},
): AsyncIterable<V> {
  const len = opts.length ?? varint()
  const buf = new ChunkBuffer(toIter(source), opts.signal)
  while (await buf.hasMore()) {
    const n = await readLength(buf, len)
    const payload = await buf.exact(n)
    yield decode(codec, payload)[0]
  }
}

/**
 * Open a writable framed sink. Returns `write(value)` (each call emits one
 * length-prefixed frame) and `close()` (releases the underlying writer and
 * closes the sink). Backpressure is honoured via `writer.ready`.
 */
export const frame = <V>(
  codec: T.Codec<V>,
  sink: WritableStream<Uint8Array>,
  opts: FrameOpts = {},
): { write(value: V): Promise<void>; close(): Promise<void> } => {
  const len = opts.length ?? varint()
  const w = sink.getWriter()
  return {
    async write(value: V) {
      opts.signal?.throwIfAborted()
      const payload = encode(codec, value)
      const head = encode(len, payload.length)
      await w.ready
      await w.write(head)
      await w.write(payload)
    },
    async close() {
      try {
        await w.close()
      } finally {
        w.releaseLock()
      }
    },
  }
}

/**
 * Read all bytes from `source` and decode a single value with `codec`. Use
 * this when the source produces exactly one encoded value (e.g. a
 * `fetch().body` for a sized response). For streams of multiple records,
 * use {@link unframe}.
 */
export const decodeFrom = async <V>(
  codec: T.Codec<V>,
  source: ByteSource,
  opts: { signal?: AbortSignal } = {},
): Promise<V> => {
  const it = toIter(source)
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    opts.signal?.throwIfAborted()
    const { done, value } = await it.next()
    if (done) break
    if (value && value.length > 0) {
      chunks.push(value)
      total += value.length
    }
  }
  // One-chunk fast path — pass through without copy.
  if (chunks.length === 1) return decode(codec, chunks[0]!)[0]
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.length
  }
  return decode(codec, buf)[0]
}

/**
 * Encode `value` with `codec` and write the resulting bytes to `sink`.
 * Honours backpressure via `writer.ready`. The sink is left open — callers
 * are responsible for `sink.close()` if they want to terminate the stream.
 */
export const encodeTo = async <V>(
  codec: T.Codec<V>,
  value: V,
  sink: WritableStream<Uint8Array>,
  opts: { signal?: AbortSignal } = {},
): Promise<void> => {
  opts.signal?.throwIfAborted()
  const w = sink.getWriter()
  try {
    const buf = encode(codec, value)
    await w.ready
    await w.write(buf)
  } finally {
    w.releaseLock()
  }
}
