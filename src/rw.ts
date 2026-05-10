import { Codec, Decoded, Encoder, Reader, Sized, Writer } from './codec.js'

/** Measures the size of a value encoded by a codec. */
export const measure = <T>(codec: Codec<T>, value: T): number => {
  if ('s' in codec) return (codec as Sized<number, any, any>).s
  return codec.e({ write: (n) => n }, value)
}

/** Encodes a value into a `Uint8Array` using the provided codec. */
export const encode = <T>(codec: Codec<T>, value: T, w?: Writer & { flush: () => Uint8Array }): Uint8Array => {
  const wr = w ?? writer((codec as Sized<any>).s)
  codec.e(wr, value)
  const result = wr.flush()
  return result
}

/** Encodes a value into a `Uint8Array` using the provided codec. */
export const encodeInto = <T>(bincode: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let pos = offset
  const w: Writer = {
    write: (n, fn) => {
      fn(dv, pos)
      pos += n
      return n
    },
  }
  bincode.e(w, value)
  return pos
}

/** Writes a value to a writer using the provided codec */
export const write = <E, W extends Writer>(writer: W, codec: Encoder<E>, value: E): number => codec.e(writer, value)

/**
 * Decodes a value from a `Uint8Array` using the provided codec.
 *
 * The third argument is either a starting byte offset, or an options object:
 * - `offset` — starting byte offset (default `0`)
 * - `trace` — when `true`, errors are wrapped in a {@link DecodeError} carrying the field path and byte offset (default `false`, throws plain `RangeError` on overread)
 */
export const decode = <T>(
  codec: Codec<T>,
  value: Uint8Array,
  opts: number | { offset?: number; trace?: boolean } = 0,
): [T, number] => {
  const r = reader(value, opts)
  return [codec.d(r), r.pos]
}

/**
 * Reads a sequence of values from a reader using the provided codecs.
 *
 * @example Continue reading from the same cursor
 * ```ts
 * const r = b.reader(buf)
 * const [header] = b.read(r, b.uint32())
 * const [body]   = b.read(r, b.bytes())
 * ```
 */
export const read = <const A extends Codec<any, any>[], R extends Reader>(
  reader: R,
  ...codes: A
): { [K in keyof A]: Decoded<A[K]> } => codes.map((c) => c.d(reader)) as any

/** Creates a writer for assembling binary data. */
export const writer = (size?: number): Writer & { flush: () => Uint8Array } => {
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    const dv = new DataView(buf.buffer)
    let pos = 0
    return {
      write: (n, fn) => (fn(dv, pos), (pos += n), n),
      flush: () => buf,
    }
  }

  let buf = new Uint8Array(256)
  let dv = new DataView(buf.buffer)
  let pos = 0
  return {
    write(n, fn) {
      if (pos + n > buf.length) {
        let cap = buf.length
        while (pos + n > cap) cap *= 2
        const next = new Uint8Array(cap)
        next.set(buf.subarray(0, pos))
        buf = next
        dv = new DataView(buf.buffer)
      }
      fn(dv, pos)
      pos += n
      return n
    },
    flush: () => buf.slice(0, pos),
  }
}

export type DecodeOpts = number | { offset?: number; trace?: boolean }

/** Creates a reader for parsing binary data from a `Uint8Array` */
export const reader = (buf: Uint8Array, opts: DecodeOpts = 0): Reader => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const o = typeof opts === 'number' ? { offset: opts } : opts
  const r: Reader = {
    pos: o.offset ?? 0,
    read(n, fn) {
      if (this.pos + n > dv.byteLength) throw new RangeError(`Expected ${this.pos + n} bytes, got ${dv.byteLength}`)
      const t = fn(dv, this.pos, this.pos + n)
      this.pos += n
      return t
    },
    decode(c, _) {
      return c.d(this)
    },
  }
  if (o.trace)
    r.decode = (c, seg) => {
      const start = r.pos
      try {
        return c.d(r)
      } catch (e) {
        if (e instanceof DecodeError) {
          if (seg) e.path.unshift(seg)
          e._fmt()
          throw e
        }
        const err = new DecodeError(seg ? [seg] : [], start, e)
        if ('captureStackTrace' in Error) {
          ;(Error as any).captureStackTrace(err, decode)
        }
        throw err
      }
    }
  return r
}

/** Error thrown when decoding fails, with field-path and byte-offset context. */
export class DecodeError extends Error {
  constructor(
    public path: (string | number)[],
    public offset: number,
    cause: unknown,
  ) {
    super('', { cause })
    this.name = 'DecodeError'
    this._fmt()
  }
  /** @internal */
  _fmt() {
    const p = this.path.map((s, i) => (typeof s === 'number' ? `[${s}]` : i === 0 ? s : `.${s}`)).join('')
    const c = this.cause instanceof Error ? this.cause.message : String(this.cause)
    this.message = `failed decoding '${p}' at offset ${this.offset}: ${c}`
  }
}
