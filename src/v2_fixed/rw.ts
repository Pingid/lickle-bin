import { Codec, Decoded, Encoder, Reader, Sized, Writer } from './codec.js'

export type FlushWriter = Writer & { flush: () => Uint8Array }
export type DecodeOpts = number | { offset?: number }

/** Measures the size of a value encoded by a codec. */
export const measure = <T>(codec: Codec<T>, value: T): number => {
  if ('s' in codec) return (codec as Sized<number, any, any>).s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

/** Encodes a value into a `Uint8Array` using the provided codec. */
export const encode = <T>(codec: Codec<T>, value: T, w?: FlushWriter): Uint8Array => {
  const wr = w ?? writer((codec as Sized<any>).s)
  codec.e(wr, value)
  return wr.flush()
}

/** Encodes a value into an existing `Uint8Array`, returning the next write offset. */
export const encodeInto = <T>(codec: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const w: Writer = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: offset,
    grow() {},
  }
  codec.e(w, value)
  return w.pos
}

/** Writes a value to a writer using the provided codec. */
export const write = <E, W extends Writer>(w: W, codec: Encoder<E>, value: E): number => codec.e(w, value)

/**
 * Decodes a value from a `Uint8Array` using the provided codec.
 *
 * The third argument is either a starting byte offset, or an options object:
 * - `offset` — starting byte offset (default `0`)
 */
export const decode = <T>(codec: Codec<T>, value: Uint8Array, opts: DecodeOpts = 0): [T, number] => {
  const r = reader(value, opts)
  return [codec.d(r), r.pos]
}

/**
 * Reads a sequence of values from a reader using the provided codecs.
 *
 * @example Continue reading from the same cursor
 * ```ts
 * const r = b.reader(buf)
 * const [header, body] = b.read(r, b.uint32(), b.bytes())
 * ```
 */
export const read = <const A extends Codec<any, any>[], R extends Reader>(
  r: R,
  ...codes: A
): { [K in keyof A]: Decoded<A[K]> } => codes.map((c) => c.d(r)) as any

/** Creates a writer for assembling binary data. If `size` is provided, the buffer is pre-allocated and won't grow. */
export const writer = (size?: number): FlushWriter => {
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    return {
      buf,
      dv: new DataView(buf.buffer),
      pos: 0,
      grow() {},
      flush() {
        return this.buf
      },
    }
  }
  const w: FlushWriter = {
    buf: new Uint8Array(256),
    dv: undefined as any,
    pos: 0,
    grow(n) {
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

/** Creates a reader for parsing binary data from a `Uint8Array`. */
export const reader = (buf: Uint8Array, opts: DecodeOpts = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  return {
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
  }
}
