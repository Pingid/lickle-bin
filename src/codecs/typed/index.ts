import * as L from '../../lib/index.ts'

/**
 * Codec for a numeric `TypedArray` (e.g. `Uint16Array`); endianness defaults to little-endian.
 *
 * Unsized on the wire — decode consumes all remaining bytes in the frame. Wrap in `framed`/`sized` to delimit.
 */
export const array: array.Typed = <A extends array.Constructor>(Ctor: A, len?: number, littleEndian?: boolean) => {
  const bpe = Ctor.BYTES_PER_ELEMENT
  const le = littleEndian ?? true
  const needsSwap = HOST_LE !== le && bpe > 1
  if (len !== undefined) {
    if (needsSwap) return beSized(Ctor, bpe, len)
    return leSized(Ctor, bpe, len)
  }
  if (needsSwap) return beUnbounded(Ctor, bpe)
  return leUnbounded(Ctor, bpe) as any
}

export declare namespace array {
  export interface Typed {
    <A extends array.Constructor>(Ctor: A, len: number, littleEndian?: boolean): array.Sized<A>
    <A extends array.Constructor>(Ctor: A, len?: number, littleEndian?: boolean): array.Unbounded<A>
  }

  export type Constructor =
    | Uint8ArrayConstructor
    | Int8ArrayConstructor
    | Uint16ArrayConstructor
    | Int16ArrayConstructor
    | Uint32ArrayConstructor
    | Int32ArrayConstructor
    | Float32ArrayConstructor
    | Float64ArrayConstructor
    | BigInt64ArrayConstructor
    | BigUint64ArrayConstructor

  export type Shape<A extends Constructor = Constructor> = L.Codec.Shape<'typed.array', { constructor: A; le: boolean }>
  export type Codec<A extends Constructor = Constructor> = Shape<A> & L.Codec.Type<InstanceType<A>>
  export type Unbounded<A extends Constructor = Constructor> = Codec<A> & L.Codec.NoBounds
  export type Sized<A extends Constructor = Constructor> = Codec<A> & L.Codec.Size
}

const leSized = (Ctor: array.Constructor, bpe: number, len: number): array.Sized<any> => {
  const staticByteLen = len * bpe
  return {
    label: 'typed.array',
    s: staticByteLen,
    shape: { constructor: Ctor, le: true },
    e: (w, v) => {
      if (v.length !== len) throw new RangeError(`typed: expected ${len} elements, got ${v.length}`)
      w.buf.set(new Uint8Array(v.buffer, v.byteOffset, staticByteLen), w.pos)
      w.pos += staticByteLen
    },
    d: (r) => {
      const copy = r.buf.slice(r.pos, r.pos + staticByteLen)
      r.pos += staticByteLen
      return new Ctor(copy.buffer)
    },
  }
}

const beSized = (Ctor: array.Constructor, bpe: number, len: number): array.Sized<any> => {
  const staticByteLen = len * bpe
  return {
    label: 'typed.array',
    s: staticByteLen,
    shape: { constructor: Ctor, le: false },
    e: (w, v) => {
      if (v.length !== len) throw new RangeError(`typed: expected ${len} elements, got ${v.length}`)
      w.buf.set(new Uint8Array(v.buffer, v.byteOffset, staticByteLen), w.pos)
      swap(w.buf.subarray(w.pos, w.pos + staticByteLen), bpe)
      w.pos += staticByteLen
    },
    d: (r) => {
      const copy = r.buf.slice(r.pos, r.pos + staticByteLen)
      swap(copy, bpe)
      r.pos += staticByteLen
      return new Ctor(copy.buffer)
    },
  }
}

const leUnbounded = (Ctor: array.Constructor, bpe: number): array.Unbounded<any> => ({
  label: 'typed.array',
  unbounded: true,
  shape: { constructor: Ctor, le: true },
  e: (w, v) => {
    const byteLen = v.length * bpe
    w.ensure(byteLen)
    w.buf.set(new Uint8Array(v.buffer, v.byteOffset, byteLen), w.pos)
    w.pos += byteLen
  },
  d: (r) => {
    const copy = r.buf.slice(r.pos, r.end)
    r.pos = r.end
    return new Ctor(copy.buffer)
  },
})

const beUnbounded = (Ctor: array.Constructor, bpe: number): array.Unbounded<any> => ({
  label: 'typed.array',
  unbounded: true,
  shape: { constructor: Ctor, le: false },
  e: (w, v) => {
    const byteLen = v.length * bpe
    w.ensure(byteLen)
    w.buf.set(new Uint8Array(v.buffer, v.byteOffset, byteLen), w.pos)
    swap(w.buf.subarray(w.pos, w.pos + byteLen), bpe)
    w.pos += byteLen
  },
  d: (r) => {
    const copy = r.buf.slice(r.pos, r.end)
    swap(copy, bpe)
    r.pos = r.end
    return new Ctor(copy.buffer)
  },
})

export const struct = <const K extends readonly string[]>(
  keys: K,
  Ctor: array.Constructor,
  littleEndian?: boolean,
): struct.Codec<K> => {
  const len = keys.length
  const arrCodec = array(Ctor, len, littleEndian)
  return {
    label: 'typed.struct',
    s: arrCodec.s,
    shape: { constructor: Ctor, le: littleEndian ?? true, keys },
    e: (w, v) => {
      const typedArr = new Ctor(len)
      for (let i = 0; i < len; i++) typedArr[i] = (v as any)[keys[i]!]!
      arrCodec.e(w, typedArr)
    },
    d: (r) => {
      const typedArr = arrCodec.d(r)
      const out: any = {}
      for (let i = 0; i < len; i++) out[keys[i]!] = typedArr[i]
      return out
    },
  }
}

export declare namespace struct {
  export type Shape<K extends readonly string[] = readonly string[]> = L.Codec.Shape<
    'typed.struct',
    { keys: K; constructor: array.Constructor; le: boolean }
  >
  export type Codec<K extends readonly string[] = readonly string[]> = Shape<K> &
    L.Codec.Sized<Record<K[number], number>, Record<K[number], number>, number>
}

// ---------------- Helper functions ----------------
const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

// In-place byte swap. Cheaper than per-element DataView when host ≠ wire.
const swap = (b: Uint8Array, n: number) => {
  if (n < 2) return
  for (let i = 0; i < b.length; i += n)
    for (let j = 0, k = n - 1; j < k; j++, k--) {
      const t = b[i + j]!
      b[i + j] = b[i + k]!
      b[i + k] = t
    }
}
