import type { Codec } from './types.ts'
import { is } from './lib/index.ts'

export declare namespace io {
  /** Writer that owns its buffer and exposes `flush()` to return the written bytes. */
  export type Writer = Codec.Writer & { flush: () => Uint8Array }

  /** Options accepted by `reader`, `writer`, `encode`, `decode`. */
  export type Options = {
    /** Byte offset to start reading/writing from. */
    offset?: number
    /** Skip bounds checks for a small speedup; only safe for buffers you own/produced. */
    trust?: boolean
  }
}

/** Returns the encoded byte length of `value` without retaining the encoded bytes. */
export function measure<T>(codec: Codec.Type<T>, value: T): number {
  if (is.sized(codec)) return codec.s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

/** Encodes `value` and returns the bytes. With no target, allocates. */
export function encode<T>(codec: Codec.Type<T>, value: T): Uint8Array
/** Encodes `value` into `into` at `offset` and returns a subarray view of the written bytes. */
export function encode<T>(codec: Codec.Type<T>, value: T, into: Uint8Array, offset?: number): Uint8Array
export function encode<T>(codec: Codec.Type<T>, value: T, into?: Uint8Array, offset = 0): Uint8Array {
  if (into) {
    const w: Codec.Writer = {
      buf: into,
      dv: new DataView(into.buffer, into.byteOffset, into.byteLength),
      pos: offset,
      ensure: _throwGrow,
    }
    codec.e(w, value)
    return into.subarray(offset, w.pos)
  }
  if (is.sized(codec)) {
    const buf = new Uint8Array(codec.s)
    const w: io.Writer = { buf, dv: new DataView(buf.buffer), pos: 0, ensure: _throwGrow, flush: _flushOwn }
    codec.e(w, value)
    return buf
  }
  const w = writer()
  codec.e(w, value)
  return w.flush()
}

/** Decodes one value from `buf`. */
export function decode<T>(codec: Codec.Type<T>, buf: Uint8Array, opts?: io.Options): T
/** Decodes one value from an existing `Reader`; the reader's `pos` is advanced. */
export function decode<T>(codec: Codec.Type<T>, r: Codec.Reader): T
export function decode<T>(codec: Codec.Type<T>, src: Uint8Array | Codec.Reader, opts?: io.Options): T {
  const r = src instanceof Uint8Array ? reader(src, opts) : src
  if (is.sized(codec)) r.ensure(codec.s)
  return codec.d(r)
}

/** Writes `value` to an existing writer using `codec`; useful for stitching multiple codecs into one buffer. */
export function write<E>(w: Codec.Writer, codec: Codec.Encoder<E>, value: E): void {
  return codec.e(w, value)
}

/** Decodes a sequence of codecs from an existing reader; returns a tuple of their values. */
export function read<const A extends Codec.Type<any, any>[]>(
  r: Codec.Reader,
  ...codecs: A
): { [K in keyof A]: Codec.Decoded<A[K]> } {
  return codecs.map((c) => c.d(r)) as any
}

/**
 * Creates a `FlushWriter`.
 *
 * - `writer()` allocates a 256-byte buffer that doubles on demand.
 * - `writer(size)` preallocates exactly `size` bytes; writes past `size` throw `RangeError`.
 * - `writer(buf)` wraps an existing buffer; writes past `buf.length` throw `RangeError`.
 *   Pass `{ trust: true }` for a no-op `ensure` when capacity is guaranteed.
 *
 * For an `ArrayBuffer` slice, pass `new Uint8Array(ab, offset, length)`.
 */
export function writer(): io.Writer
export function writer(size: number): io.Writer
export function writer(buf: Uint8Array, opts?: io.Options): io.Writer
export function writer(arg?: number | Uint8Array, opts?: io.Options): io.Writer {
  if (typeof arg === 'number') {
    const buf = new Uint8Array(arg)
    return { buf, dv: new DataView(buf.buffer), pos: 0, ensure: _throwGrow, flush: _flushSub }
  }
  if (arg) {
    return {
      buf: arg,
      dv: new DataView(arg.buffer, arg.byteOffset, arg.byteLength),
      pos: opts?.offset ?? 0,
      ensure: opts?.trust ? _noop : _throwGrow,
      flush: _flushSub,
    }
  }
  const buf = new Uint8Array(256)
  return { buf, dv: new DataView(buf.buffer), pos: 0, ensure: _growDouble, flush: _flushSlice }
}

/** Creates a `Reader` over `buf`. */
export function reader(buf: Uint8Array, opts?: io.Options): Codec.Reader {
  return {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: opts?.offset ?? 0,
    end: buf.byteLength,
    ensure: opts?.trust ? _noop : _checkExpected,
  }
}

const _noop = () => {}

function _throwGrow(this: Codec.Writer, n: number) {
  if (this.pos + n > this.buf.length) {
    throw new RangeError(`writer: out of space (need ${n}, have ${this.buf.length - this.pos})`)
  }
}

function _growDouble(this: Codec.Writer, n: number) {
  if (this.pos + n <= this.buf.length) return
  let cap = this.buf.length
  while (this.pos + n > cap) cap *= 2
  const next = new Uint8Array(cap)
  next.set(this.buf.subarray(0, this.pos))
  this.buf = next
  this.dv = new DataView(next.buffer)
}

function _flushOwn(this: io.Writer) {
  return this.buf
}
function _flushSub(this: io.Writer) {
  return this.buf.subarray(0, this.pos)
}
function _flushSlice(this: io.Writer) {
  return this.buf.slice(0, this.pos)
}

function _checkExpected(this: Codec.Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
