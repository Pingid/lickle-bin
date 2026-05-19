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
      ensure: _throwGrow,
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
    ensure: _throwGrow,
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
      ensure: opts?.trust ? _noopGrow : _throwGrow,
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
      ensure: _throwGrow,
      flush() {
        return this.buf.subarray(0, this.pos)
      },
    }
  }
  const w: FlushWriter = {
    buf: new Uint8Array(256),
    dv: undefined as any,
    pos: 0,
    ensure(n) {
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
  if (isSized(codec)) r.ensure(codec.s)
  return [codec.d(r), r.pos]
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
}

/** Creates a `Reader` over `buf`. Pass a number as a shorthand for `{ offset }`. */
export const reader = (buf: Uint8Array, opts: ReaderOptions | number = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  return {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
    ensure: o.trust ? _noopExpected : _checkExpected,
  }
}

const _checkExpected = function (this: Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
const _noopExpected = () => {}
