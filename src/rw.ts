import { Codec, Decoded, Encoder, Reader, Writer } from './types.js'
import { is } from './lib/index.js'

/** Writer that owns its buffer and exposes `flush()` to return the written bytes. */
export type FlushWriter = Writer & { flush: () => Uint8Array }

/** Options accepted by `reader`, `writer`, `encode`, `decode`. */
export type IoOpts = {
  /** Byte offset to start reading/writing from. */
  offset?: number
  /** Skip bounds checks for a small speedup; only safe for buffers you own/produced. */
  trust?: boolean
}

/** Returns the encoded byte length of `value` without retaining the encoded bytes. */
export const measure = <T>(codec: Codec<T>, value: T): number => {
  if (is.sized(codec)) return codec.s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

/** Encodes `value` and returns the bytes. With no target, allocates. */
export function encode<T>(codec: Codec<T>, value: T): Uint8Array
/** Encodes `value` into an existing `FlushWriter`, returning `flush()`. */
export function encode<T>(codec: Codec<T>, value: T, into: FlushWriter): Uint8Array
/** Encodes `value` into `into` at `offset` and returns a subarray view of the written bytes. */
export function encode<T>(codec: Codec<T>, value: T, into: Uint8Array, offset?: number): Uint8Array
export function encode<T>(codec: Codec<T>, value: T, into?: FlushWriter | Uint8Array, offset = 0): Uint8Array {
  if (into instanceof Uint8Array) {
    const w: Writer = {
      buf: into,
      dv: new DataView(into.buffer, into.byteOffset, into.byteLength),
      pos: offset,
      ensure: _throwGrow,
    }
    codec.e(w, value)
    return into.subarray(offset, w.pos)
  }
  if (into) {
    codec.e(into, value)
    return into.flush()
  }
  if (is.sized(codec)) {
    const buf = new Uint8Array(codec.s)
    const w: FlushWriter = { buf, dv: new DataView(buf.buffer), pos: 0, ensure: _throwGrow, flush: _flushOwn }
    codec.e(w, value)
    return buf
  }
  const w = writer()
  codec.e(w, value)
  return w.flush()
}

/** Decodes one value and returns `[value, pos]` (the new read position). */
export function decode<T>(codec: Codec<T>, buf: Uint8Array, opts?: IoOpts | number): [T, number]
/** Decodes one value from an existing `Reader`; the reader's `pos` is advanced. */
export function decode<T>(codec: Codec<T>, r: Reader): [T, number]
export function decode<T>(codec: Codec<T>, src: Uint8Array | Reader, opts: IoOpts | number = 0): [T, number] {
  const r = src instanceof Uint8Array ? reader(src, opts) : src
  if (is.sized(codec)) r.ensure(codec.s)
  return [codec.d(r), r.pos]
}

/** Writes `value` to an existing writer using `codec`; useful for stitching multiple codecs into one buffer. */
export const write = <E>(w: Writer, codec: Encoder<E>, value: E): void => codec.e(w, value)

/** Decodes a sequence of codecs from an existing reader; returns a tuple of their values. */
export const read = <const A extends Codec<any, any>[]>(r: Reader, ...codecs: A): { [K in keyof A]: Decoded<A[K]> } =>
  codecs.map((c) => c.d(r)) as any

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
export function writer(): FlushWriter
export function writer(size: number): FlushWriter
export function writer(buf: Uint8Array, opts?: IoOpts): FlushWriter
export function writer(arg?: number | Uint8Array, opts?: IoOpts): FlushWriter {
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

/** Creates a `Reader` over `buf`. Pass a number as a shorthand for `{ offset }`. */
export const reader = (buf: Uint8Array, opts: IoOpts | number = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  return {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
    ensure: o.trust ? _noop : _checkExpected,
  }
}

const _noop = () => {}

function _throwGrow(this: Writer, n: number) {
  if (this.pos + n > this.buf.length) {
    throw new RangeError(`writer: out of space (need ${n}, have ${this.buf.length - this.pos})`)
  }
}

function _growDouble(this: Writer, n: number) {
  if (this.pos + n <= this.buf.length) return
  let cap = this.buf.length
  while (this.pos + n > cap) cap *= 2
  const next = new Uint8Array(cap)
  next.set(this.buf.subarray(0, this.pos))
  this.buf = next
  this.dv = new DataView(next.buffer)
}

function _flushOwn(this: FlushWriter) {
  return this.buf
}
function _flushSub(this: FlushWriter) {
  return this.buf.subarray(0, this.pos)
}
function _flushSlice(this: FlushWriter) {
  return this.buf.slice(0, this.pos)
}

function _checkExpected(this: Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
