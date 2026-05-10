import { isSized, Codec, Decoded, Encoder, Reader, Sized, Writer } from './types.js'

export type FlushWriter = Writer & { flush: () => Uint8Array }

export const measure = <T>(codec: Codec<T>, value: T): number => {
  if ('s' in codec) return (codec as Sized<number, any, any>).s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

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
      grow() {},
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

export const write = <E, W extends Writer>(w: W, codec: Encoder<E>, value: E): void => codec.e(w, value)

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

export const decode = <T>(reader: Reader, codec: Codec<T>): [T, number] => [codec.d(reader), reader.pos]

export const decodeFrom = <T>(codec: Codec<T>, value: Uint8Array, opts: ReaderOptions | number = 0): [T, number] => {
  const r = reader(value, opts)
  return [codec.d(r), r.pos]
}

export const read = <const A extends Codec<any, any>[], R extends Reader>(
  r: R,
  ...codes: A
): { [K in keyof A]: Decoded<A[K]> } => codes.map((c) => c.d(r)) as any

export type ReaderOptions = {
  /**
   * The offset to start reading from.
   */
  offset?: number
  /**
   * `trust: true` installs a no-op `expected`, skipping all bounds checks. Use
   * only when you fully trust the input bytes (e.g. you produced them yourself
   * in the same process). Saves the per-primitive method call but UB on bad input.
   */
  trust?: boolean
}

export const reader = (buf: Uint8Array, opts: ReaderOptions | number = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  return {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
    expected: o.trust ? _noopExpected : _checkExpected,
  }
}

const _checkExpected = function (this: Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
const _noopExpected = () => {}
