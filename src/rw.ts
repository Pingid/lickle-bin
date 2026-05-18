import { Codec, Decoded, Encoder, Reader, Sized, Writer } from './types.js'
import { isSized } from './lib/index.js'

/** Writer that owns its buffer and exposes `flush()` to return the written bytes. */
export type FlushWriter = Writer & { flush: () => Uint8Array }

/** Returns the encoded byte length of `value` without retaining the encoded bytes. */
export const measure = <T>(codec: Codec<T>, value: T): number => {
  if ('s' in codec) return (codec as Sized<number, any, any>).s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

/** Encodes `value` and returns the bytes; reuses `w` when given, otherwise allocates. */
export const encode = <T>(codec: Codec<T>, value: T, w?: FlushWriter): Uint8Array => {
  if (w) {
    codec.e(w, value)
    return w.flush()
  }
  if (isSized(codec)) {
    const s = (codec as Sized<any>).s
    const buf = new Uint8Array(s)
    const wr: FlushWriter = {
      buf,
      dv: new DataView(buf.buffer),
      pos: 0,
      requires: _throwGrow,
      flush() {
        return this.buf
      },
    }
    codec.e(wr, value)
    return buf
  }
  const wr = writer()
  codec.e(wr, value)
  return wr.flush()
}

/** Encodes `value` into `buf` at `offset`; returns the new write position. The buffer is not resized. */
export const encodeInto = <T>(codec: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const w: Writer = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: offset,
    requires: _throwGrow,
  }
  codec.e(w, value)
  return w.pos
}

/** Writes `value` to an existing writer using `codec`; useful for stitching multiple codecs into one buffer. */
export const write = <E, W extends Writer>(w: W, codec: Encoder<E>, value: E): void => codec.e(w, value)

/** Options accepted by `writer(buf, opts)`. */
export type WriterOptions = {
  /** Make `grow()` a true no-op when you've proven capacity ahead of time. */
  trust?: boolean
}

/**
 * Creates a `FlushWriter`.
 *
 * - `writer()` allocates a 256-byte buffer that doubles on demand.
 * - `writer(size)` preallocates exactly `size` bytes; writes past `size` throw.
 * - `writer(buf)` wraps an existing buffer; writes past `buf.length` throw `RangeError`.
 *   Pass `{ trust: true }` for a true no-op `grow` when capacity is guaranteed.
 *
 * For an `ArrayBuffer` slice, pass `new Uint8Array(ab, offset, length)`.
 */
export const writer: {
  (): FlushWriter
  (size: number): FlushWriter
  (buf: Uint8Array, opts?: WriterOptions): FlushWriter
} = (arg?: number | Uint8Array, opts?: WriterOptions): FlushWriter => {
  if (arg instanceof Uint8Array) {
    return {
      buf: arg,
      dv: new DataView(arg.buffer, arg.byteOffset, arg.byteLength),
      pos: 0,
      requires: opts?.trust ? _noopGrow : _throwGrow,
      flush() {
        return this.buf.subarray(0, this.pos)
      },
    }
  }
  if (typeof arg === 'number') {
    const buf = new Uint8Array(arg)
    return {
      buf,
      dv: new DataView(buf.buffer),
      pos: 0,
      requires: _throwGrow,
      flush() {
        return this.buf.subarray(0, this.pos)
      },
    }
  }
  const w: FlushWriter = {
    buf: new Uint8Array(256),
    dv: undefined as any,
    pos: 0,
    requires(n) {
      if (this.pos + n <= this.buf.length) return
      let cap = this.buf.length
      while (this.pos + n > cap) cap *= 2
      const next = new Uint8Array(cap)
      next.set(this.buf.subarray(0, this.pos))
      this.buf = next
      this.dv = new DataView(next.buffer)
    },
    flush() {
      return this.buf.slice(0, this.pos)
    },
  }
  w.dv = new DataView(w.buf.buffer)
  return w
}

const _noopGrow = () => {}
function _throwGrow(this: Writer, n: number) {
  if (this.pos + n > this.buf.length) {
    throw new RangeError(`writer: out of space (need ${n}, have ${this.buf.length - this.pos})`)
  }
}

/** Decodes one value from `bytes` and returns `[value, bytesRead]`; pass an offset or `ReaderOptions`. */
export const decode = <T>(codec: Codec<T>, value: Uint8Array, opts: ReaderOptions | number = 0): [T, number] => {
  const r = reader(value, opts)
  const startPos = r.pos
  try {
    if (isSized(codec)) r.expects(codec.s)
    return [codec.d(r), r.pos]
  } catch (e) {
    // Trace mode: lift any stray RangeError into a DecodeError so the user always sees the trace contract.
    if (r.trace && !(e instanceof DecodeError)) {
      throw new DecodeError(startPos, e)
    }
    throw e
  }
}

/** Decodes a sequence of codecs from an existing reader; returns a tuple of their values. */
export const read = <const A extends Codec<any, any>[]>(r: Reader, ...codes: A): { [K in keyof A]: Decoded<A[K]> } =>
  codes.map((c) => c.d(r)) as any

/** Options accepted by `reader` / `decode`. */
export type ReaderOptions = {
  /** Byte offset to start reading from. */
  offset?: number
  /** Skip bounds checks for a small speedup; only safe for bytes you produced yourself. */
  trust?: boolean
  /** Track the field path so failures throw a `DecodeError` with location info. */
  trace?: boolean
}

/** Creates a `Reader` over `buf`. Pass a number as a shorthand for `{ offset }`. */
export const reader = (buf: Uint8Array, opts: ReaderOptions | number = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  const r: Reader = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
    expects: o.trust && !o.trace ? _noopExpected : _checkExpected,
    trace: !!o.trace,
  }
  return r
}

const _checkExpected = function (this: Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
const _noopExpected = () => {}

/** Trace-mode child decode: pushes `seg` on the path, runs `c.d(r)`, attaches it to any thrown error. */
export const traceChild = <T>(r: Reader, _parent: Codec<any>, child: Codec<T>, seg: string | number | undefined): T => {
  const start = r.pos
  try {
    // Pre-check sized leaves so the segment we just pushed gets blamed on the path; for
    // composites (have `.kind`) we defer so their own d() can drill into the specific field.
    if (isSized(child) && !('kind' in child)) r.expects(child.s)
    const v = child.d(r)
    return v
  } catch (e) {
    throw DecodeError.traceCause(e, start, seg)
  }
}

/** Error thrown when a trace-mode decode fails; `path` and `offset` locate the failure. */
export class DecodeError extends Error {
  public path: (string | number)[] = []

  static traceCause(e: unknown, offset: number = 0, at?: string | number) {
    if (e instanceof DecodeError) {
      if (at !== undefined) {
        e.path.unshift(at)
        e._fmt()
      }
      return e
    }
    return new DecodeError(offset, e, at)
  }

  constructor(
    public offset: number,
    cause: unknown,
    at?: string | number,
  ) {
    super('DecodeError', { cause })
    this.name = 'DecodeError'
    if (at !== undefined) this.path.push(at)
    this._fmt()
  }

  private _fmt() {
    const p = this.path.map((s, i) => (typeof s === 'number' ? `[${s}]` : i === 0 ? s : `.${s}`)).join('')
    const c = this.cause instanceof Error ? this.cause.message : String(this.cause)
    this.message = `failed decoding '${p}' at offset ${this.offset}: ${c}`
  }
}
