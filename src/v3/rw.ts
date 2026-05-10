import { Codec, Decoded, Encoder, Reader, Sized, Writer } from './codec.js'

export type FlushWriter = Writer & { flush: () => Uint8Array }
export type DecodeOpts = number | { offset?: number }

/** Measures the byte size required to encode a value with the given codec. */
export const measure = <T>(codec: Codec<T>, value: T): number =>
  's' in codec ? (codec as Sized<number, any, any>).s : codec.m(value)

/** Encodes a value into a `Uint8Array` using the provided codec. */
export const encode = <T>(codec: Codec<T>, value: T): Uint8Array => {
  const buf = new Uint8Array(measure(codec, value))
  codec.e({ buf, dv: new DataView(buf.buffer), pos: 0 }, value)
  return buf
}

/** Encodes a value into an existing `Uint8Array`, returning the next write offset. */
export const encodeInto = <T>(codec: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const w: Writer = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: offset,
  }
  codec.e(w, value)
  return w.pos
}

/** Writes a value to a writer using the provided codec. */
export const write = <E, W extends Writer>(w: W, codec: Encoder<E>, value: E): void => codec.e(w, value)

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

/** Creates a pre-sized writer for assembling binary data. v3 encoders never grow; callers must size the buffer up-front (e.g. via {@link measure}). */
export const writer = (size: number): FlushWriter => {
  const buf = new Uint8Array(size)
  return {
    buf,
    dv: new DataView(buf.buffer),
    pos: 0,
    flush() {
      return this.buf
    },
  }
}

/** Creates a reader for parsing binary data from a `Uint8Array`. */
export const reader = (buf: Uint8Array, opts: DecodeOpts = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  return {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
  }
}
