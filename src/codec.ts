/** Writes bytes to a buffer, returning the number of bytes written. */
export type Writer = {
  write: (size: number, fn: (dv: DataView, offset: number) => void) => number
}

/** Reads bytes from a buffer. */
export type Reader = {
  pos: number
  /** Reads a value from the buffer. */
  read: <R>(size: number, fn: (dv: DataView, offset: number, end: number) => R) => R
  /** Hook for decoding a child value with path context (e.g. for diagnostics). */
  decode: <T>(c: Decoder<T>, trace?: string | number) => T
}

/** Encodes a value, returning the number of bytes written. */
export type Encoder<E> = { e: (writer: Writer, value: E) => number }
/** Decodes a value. */
export type Decoder<D> = { d: (reader: Reader) => D }
/** Combined encoder/decoder. */
export type Codec<D, E = D> = Decoder<D> & Encoder<E>
/** Codec with fixed byte size. */
export type Sized<D, E = D, S extends number = number> = { s: S } & Codec<D, E>

/** Codec for a literal value that is not stored in the buffer. */
export type Literal<V> = { value: V } & Sized<V, V, 0>
/** Codec for optional used for type inference on structs */
export type Opt<D, E = D> = { optional: true } & Codec<D, E>

/** Extracts codec's decoded type. */
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
/** Extracts codec's encodable type. */
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

/** Checks if a codec is a fixed-size codec. */
export const isSized = <D, E = D, S extends number = number>(c: Sized<D, E, S> | Codec<D, E>): c is Sized<D, E, S> =>
  's' in c

// helper types
type Compute<T> = { [K in keyof T]: T[K] } & {}
// type UnionToIntersection<U> = (U extends any ? (x: U) => void : never) extends (x: infer I) => void ? I : never

/** Wraps an inner codec with a pair of mapping functions */
export const imap = <B extends Codec<any>, D>(
  inner: B,
  d: (v: Decoded<B>) => D,
  e: (v: D) => NoInfer<Encodable<B>>,
): Compute<Omit<B, 'd' | 'e'> & Codec<D>> => ({ ...inner, e: (w, v) => inner.e(w, e(v)), d: (r) => d(inner.d(r)) })

export const fallback = <B extends Codec<any>>(inner: B, value: Decoded<B>): B => ({
  ...inner,
  d: (r) => {
    const pos = r.pos
    try {
      return inner.d(r)
    } catch {
      r.pos = pos
      return value
    }
  },
})

export type ScalarCodec<S extends number = number, D = number, E = D> = Sized<D, E, S>

/** Creates a codec for an 8-bit unsigned integer. */
export const uint8: {
  (): ScalarCodec<1>
  <const O extends number = number>(): ScalarCodec<1, O>
} = (): ScalarCodec<1> => ({
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setUint8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getUint8(o)),
})

/** Creates a codec for an 8-bit signed integer. */
export const int8: {
  (): ScalarCodec<1>
  <const O extends number = number>(): ScalarCodec<1, O>
} = (): ScalarCodec<1> => ({
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setInt8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getInt8(o)),
})

/** Creates a codec for a 16-bit unsigned integer. */
export const uint16: {
  (le?: boolean): ScalarCodec<2>
  <const O extends number = number>(le?: boolean): ScalarCodec<2, O>
} = (le?: boolean): ScalarCodec<2> => ({
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setUint16(o, v, le)),
  d: (r) => r.read(2, (dv, o) => dv.getUint16(o, le)),
})

/** Creates a codec for a 16-bit signed integer. */
export const int16: {
  (le?: boolean): ScalarCodec<2>
  <const O extends number = number>(le?: boolean): ScalarCodec<2, O>
} = (le?: boolean): ScalarCodec<2> => ({
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setInt16(o, v, le)),
  d: (r) => r.read(2, (dv, o) => dv.getInt16(o, le)),
})

/** Creates a codec for a 32-bit unsigned integer. */
export const uint32: {
  (le?: boolean): ScalarCodec<4>
  <const O extends number = number>(le?: boolean): ScalarCodec<4, O>
} = (le?: boolean): ScalarCodec<4> => ({
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setUint32(o, v, le)),
  d: (r) => r.read(4, (dv, o) => dv.getUint32(o, le)),
})

/** Creates a codec for a 32-bit signed integer. */
export const int32: {
  (le?: boolean): ScalarCodec<4>
  <const O extends number = number>(le?: boolean): ScalarCodec<4, O>
} = (le?: boolean): ScalarCodec<4> => ({
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setInt32(o, v, le)),
  d: (r) => r.read(4, (dv, o) => dv.getInt32(o, le)),
})

/** Creates a codec for a 32-bit float. */
export const float32: {
  (le?: boolean): ScalarCodec<4>
  <const O extends number = number>(le?: boolean): ScalarCodec<4, O>
} = (le?: boolean): ScalarCodec<4> => ({
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setFloat32(o, v, le)),
  d: (r) => r.read(4, (dv, o) => dv.getFloat32(o, le)),
})

/** Creates a codec for a 64-bit float. */
export const float64: {
  (le?: boolean): ScalarCodec<8>
  <const O extends number = number>(le?: boolean): ScalarCodec<8, O>
} = (le?: boolean): ScalarCodec<8> => ({
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setFloat64(o, v, le)),
  d: (r) => r.read(8, (dv, o) => dv.getFloat64(o, le)),
})

/** Creates a codec for a 64-bit signed BigInt. */
export const bigInt64: {
  (p?: { le?: boolean }): ScalarCodec<8, bigint>
  <const O extends bigint = bigint>(p?: { le?: boolean }): ScalarCodec<8, O>
  (p: { cast: 'number'; le?: boolean }): ScalarCodec<8, number>
  <const O extends number>(p: { cast: 'number'; le?: boolean }): ScalarCodec<8, O>
} = (p?: { cast?: 'number'; le?: boolean }): any => {
  const le = p?.le
  const c: ScalarCodec<8, bigint> = {
    s: 8,
    e: (w, v) => w.write(8, (dv, o) => dv.setBigInt64(o, v, le)),
    d: (r) => r.read(8, (dv, o) => dv.getBigInt64(o, le)),
  }
  return p?.cast === 'number' ? imap(c, Number, BigInt) : c
}

/** Creates a codec for a 64-bit unsigned BigInt. */
export const bigUint64: {
  (p?: { le?: boolean }): ScalarCodec<8, bigint>
  <const O extends bigint = bigint>(p?: { le?: boolean }): ScalarCodec<8, O>
  (p: { cast: 'number'; le?: boolean }): ScalarCodec<8, number>
  <const O extends number>(p: { cast: 'number'; le?: boolean }): ScalarCodec<8, O>
} = (p?: { cast?: 'number'; le?: boolean }): any => {
  const le = p?.le
  const c: ScalarCodec<8, bigint> = {
    s: 8,
    e: (w, v) => w.write(8, (dv, o) => dv.setBigUint64(o, v, le)),
    d: (r) => r.read(8, (dv, o) => dv.getBigUint64(o, le)),
  }
  return p?.cast === 'number' ? imap(c, Number, BigInt) : c
}

const _u8 = uint8()
const _bool: ScalarCodec<1, boolean> = { s: 1, e: (w, v) => _u8.e(w, v ? 1 : 0), d: (r) => _u8.d(r) === 1 }
/** Creates a codec for a boolean value. */
export const bool = (): ScalarCodec<1, boolean> => _bool

/** Creates a codec for a variable-length unsigned 32-bit integer (LEB128, 1-5 bytes). */
export const varint: {
  (): Codec<number>
  <const O extends number = number>(): Codec<O>
} = (): Codec<number> => ({
  e: (w, v) =>
    w.write(v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5, (dv, o) => {
      while (v >= 0x80) {
        dv.setUint8(o++, (v & 0x7f) | 0x80)
        v >>>= 7
      }
      dv.setUint8(o, v)
    }),
  d: (r) => {
    let v = 0,
      s = 0,
      b: number
    do {
      b = _u8.d(r)
      v |= (b & 0x7f) << s
      s += 7
    } while (b & 0x80)
    return v >>> 0
  },
})

/** Shared encoder/decoder */
let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
let _scratch: Uint8Array | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())
const scratch = (n: number) => {
  if (!_scratch || _scratch.length < n) _scratch = new Uint8Array(n)
  return _scratch
}
/** Returns a Uint8Array view onto a DataView's range, without copying. */
const _buf = (dv: DataView, o: number, n: number) => new Uint8Array(dv.buffer, dv.byteOffset + o, n)

type LenOpt = { length?: Codec<number> }

/** Builds a length-prefixed byte array codec using the provided length codec. */
const lpBytes = (length?: LenOpt): Codec<Uint8Array> => {
  const lc = length?.length ?? varint()
  return {
    e: (w, v) => lc.e(w, v.length) + w.write(v.length, (dv, o) => _buf(dv, o, v.length).set(v)),
    d: (r) => r.read(lc.d(r), (dv, o, e) => _buf(dv, o, e - o)),
  }
}
/** Creates a codec for a dynamic or fixed-size byte array. */
export const bytes: {
  (): Codec<Uint8Array>
  <const N extends number = number>(p: { sized: N }): Sized<Uint8Array, Uint8Array, N>
  (p: LenOpt): Codec<Uint8Array>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const tp: Sized<Uint8Array, Uint8Array, number> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => _buf(dv, o, n).set(v)),
      d: (r) => r.read(n, (dv, o) => _buf(dv, o, n).slice()),
    }
    return tp as any
  }
  return lpBytes(p as LenOpt)
}

const lpUtf8 = (length?: LenOpt): Codec<string> => {
  const lc = length?.length ?? varint()
  return {
    e: (w, v) => {
      const maxLen = v.length * 3
      const buf = scratch(maxLen)
      const { written } = te().encodeInto(v, buf)
      return lc.e(w, written) + w.write(written, (dv, o) => _buf(dv, o, written).set(buf.subarray(0, written)))
    },
    d: (r) => r.read(lc.d(r), (dv, o, e) => td().decode(_buf(dv, o, e - o))),
  }
}
/** Creates a codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const utf8: {
  (): Codec<string>
  <const T extends string = string>(): Codec<T>
  <const N extends number = number>(p: { sized: N }): Sized<string, string, N>
  <const T extends string = string, N extends number = number>(p: { sized: N }): Sized<T, T, N>
  (p: LenOpt): Codec<string>
  <const O extends string = string>(p: LenOpt): Codec<O>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const tp: Sized<string, string, number> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => _buf(dv, o, n).set(te().encode(v))),
      d: (r) =>
        r.read(n, (dv, o) =>
          td()
            .decode(_buf(dv, o, n))
            .replace(/\0+$/, ''),
        ),
    }
    return tp as any
  }
  return lpUtf8(p as LenOpt)
}

/** Creates a zero-sized codec for a literal value that is not stored in the buffer. */
export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: () => 0, d: () => value, value })

/** Wraps a codec to make its value optional, prefixed by a byte indicating presence. Note null is not undefined should use nullable instead. */
export const optional = <D, E = D>(inner: Codec<D, E>): Opt<D | undefined, E | undefined> => ({
  e: (w, v) => (typeof v === 'undefined' ? _u8.e(w, 0) : _u8.e(w, 1) + inner.e(w, v)),
  d: (r) => (_u8.d(r) === 0 ? undefined : inner.d(r)),
  optional: true,
})

/** Wraps a codec to make its value nullable, prefixed by a byte indicating presence. */
export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => ({
  e: (w, v) => (v === null ? _u8.e(w, 0) : _u8.e(w, 1) + inner.e(w, v)),
  d: (r) => (_u8.d(r) === 0 ? null : inner.d(r)!),
})

// ---------------- Structural ----------------
export type Shape<K extends string, S> = { kind: K; shape: S }

/** Dynamic-length list codec */
export type ListCodec<S extends Codec<any> = Codec<any>> = Shape<'list', { item: S; len: Codec<number> }> &
  Codec<Decoded<S>[], Encodable<S>[]>

/** Creates a dynamic-length codec for a list of items, prefixed by the list's length. */
export const list = <S extends Codec<any>>(item: S, p?: { length?: Sized<number> }): ListCodec<S> => {
  const len = p?.length ?? varint()
  const e: Encoder<any>['e'] = (w, v) => {
    let n = len.e(w, v.length)
    for (let i = 0; i < v.length; i++) n += item.e(w, v[i]!)
    return n
  }
  const d: Decoder<any>['d'] = (r) => {
    const results = new Array(len.d(r))
    for (let i = 0; i < results.length; i++) results[i] = r.decode(item, i)
    return results
  }
  return { kind: 'list', shape: { item, len }, e, d }
}

/** Array Decoded */
type _AD<S, L extends number> = Decoded<S>[] & { length: L }
/** Array Encodable */
type _AE<S, L extends number> = Encodable<S>[] & { length: L }

/** Fixed-size array codec */
export type ArrayCodec<L extends number = number, S extends Sized<any> = Sized<any>> = Shape<
  'array',
  { item: S; size: L }
> &
  Sized<_AD<S, L>, _AE<S, L>>

/** Creates a fixed-size codec for a fixed-length array of fixed-size items, with no length prefix. */
export const array = <L extends number, S extends Sized<any, any>>(size: L, item: S): ArrayCodec<L, S> => ({
  kind: 'array',
  shape: { item, size },
  s: size * item.s,
  e: (w, v) => {
    let n = 0
    for (let i = 0; i < size; i++) n += item.e(w, v[i]!)
    return n
  },
  d: (r) => {
    const results = new Array(size)
    for (let i = 0; i < size; i++) results[i] = r.decode(item, i)
    return results as any
  },
})

/** Struct Decoded */
type _SD<O> = Compute<
  {
    -readonly [K in keyof O as O[K] extends Opt<any> ? K : never]?: Decoded<O[K]>
  } & { -readonly [K in keyof O as O[K] extends Opt<any> ? never : K]: Decoded<O[K]> }
>
/** Struct Encodable */
type _SE<O> = Compute<
  {
    -readonly [K in keyof O as O[K] extends Opt<any> ? K : never]?: Encodable<O[K]>
  } & { -readonly [K in keyof O as O[K] extends Opt<any> ? never : K]: Encodable<O[K]> }
>
/** Struct Shape Sized */
type _SSS = Record<string, Sized<any, any>>
/** Struct Shape Dynamic */
type _SSD = Record<string, Codec<any, any>>

/** Struct Codec */
export type StructCodec<S extends _SSD> = Shape<'struct', S> & Codec<_SD<S>, _SE<S>>
/** Struct Sized Codec */
export type StructSizedCodec<S extends _SSS = _SSS> = Shape<'struct', S> & Sized<_SD<S>, _SE<S>>

/** Creates a codec for an object from a shape of codecs. */
export const struct: {
  <const S extends _SSS>(shape: S): StructSizedCodec<S>
  <const S extends _SSD>(shape: S): StructCodec<S>
} = (shape: _SSD): any => {
  const e: Encoder<any>['e'] = (w, v) => {
    let n = 0
    for (const k in shape) n += shape[k]!.e(w, v[k])
    return n
  }
  const d: Decoder<any>['d'] = (r) => {
    const o: any = {}
    for (const k in shape) o[k] = r.decode(shape[k]!, k)
    return o
  }

  let s = 0
  for (const k in shape) {
    if (!isSized(shape[k]!)) {
      const s: StructCodec<any> = { kind: 'struct', shape, e, d }
      return s
    }
    s += shape[k]!.s
  }

  const sh = shape as _SSS
  const bc: StructSizedCodec<any> = { kind: 'struct', shape: sh, s, e, d }
  return bc as any
}

/** Creates a codec for the intersection of multiple struct schemas. */
export const intersect: {
  <const A extends Shape<'struct', _SSS>, const B extends Shape<'struct', _SSS>>(
    a: A,
    b: B,
  ): StructSizedCodec<Compute<A['shape'] & B['shape']>>
  <const A extends Shape<'struct', _SSD>, const B extends Shape<'struct', _SSD>>(
    a: A,
    b: B,
  ): StructCodec<Compute<A['shape'] & B['shape']>>
} = (a: Shape<'struct', any>, b: Shape<'struct', any>): any => struct({ ...a.shape, ...b.shape })

/** Creates a codec for a partial object, where some fields may be missing. */
export const partial = <S extends _SSD>(
  str: Shape<'struct', S>,
): StructCodec<{ [K in keyof S]: Opt<Decoded<S[K]>, Encodable<S[K]>> }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([key, value]) => [key, optional(value)]))) as any

/** Tuple Decoded */
type _TD<T> = { [K in keyof T]: Decoded<T[K]> }
/** Tuple Encodable */
type _TE<T> = { [K in keyof T]: Encodable<T[K]> }
/** Tuple Codec */
export type TupleCodec<T extends Codec<any>[]> = Shape<'tuple', T> & Codec<_TD<T>, _TE<T>>
/** Tuple Sized Codec */
export type TupleSizedCodec<T extends Sized<any, any>[] = Sized<any, any>[]> = Shape<'tuple', T> & Sized<_TD<T>, _TE<T>>

/** Creates a codec for a fixed-length array with elements of specific types. */
export const tuple: {
  <const T extends Sized<any, any>[]>(...shape: T): TupleSizedCodec<T>
  <const T extends Codec<any>[]>(...shape: T): TupleCodec<T>
} = (...shape: Codec<any>[]): any => {
  const e: Encoder<any>['e'] = (w, v) => {
    let n = 0
    for (let i = 0; i < shape.length; i++) n += shape[i]!.e(w, v[i]!)
    return n
  }
  const d: Decoder<any>['d'] = (r) => {
    const result: any = new Array(shape.length)
    for (let i = 0; i < shape.length; i++) result[i] = r.decode(shape[i]!, i)
    return result
  }
  let s = 0
  for (const c of shape) {
    if (!isSized(c)) {
      const s: TupleCodec<Codec<any>[]> = { kind: 'tuple', shape, e, d }
      return s
    }
    s += c.s
  }
  const bc: TupleSizedCodec<Sized<any>[]> = { kind: 'tuple', shape: shape as Sized<any>[], s, e, d }
  return bc as any
}

/** Tagged Decoded */
type _TGD<T extends any[]> = { [K in keyof T]: Decoded<T[K]> }[number]
/** Tagged Encodable */
type _TGE<T extends any[]> = { [K in keyof T]: Encodable<T[K]> }[number]
/** Tagged Shape */
type _TS<T extends string> = Shape<'struct', { [K in T]: Literal<any> }>

/** Tagged Codec */
type TaggedCodec<T extends string, S extends _TS<T>[]> = Shape<'tagged', { tag: Codec<number>; shape: S }> &
  Codec<_TGD<S>, _TGE<S>>

/** Creates a codec for a taggedd union, prefixed by an integer indicating the variant. */
export const tagged = <T extends string, const S extends _TS<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: Codec<number> },
): TaggedCodec<T, S> => {
  const tc = p?.tag ?? uint8()
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  const tags = shape.map((s) => String(s.shape[tag].value))
  return {
    kind: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      return tc.e(w, idx) + (shape[idx] as any).e(w, v)
    },
    d: (r) => {
      const i = tc.d(r)
      return r.decode(shape[i]! as any, tags[i]!)
    },
  }
}

export type MapCodec<K, V> = Shape<'map', { key: Codec<K>; value: Codec<V> }> &
  Codec<Map<Decoded<K>, Decoded<V>>, Map<Encodable<K>, Encodable<V>>>

/** Creates a codec for a `Map`, prefixed by the map's size, with separate codecs for keys and values. */
export const map = <K, V>(key: Codec<K>, value: Codec<V>, p?: LenOpt): MapCodec<K, V> => {
  const length = p?.length ?? varint()
  return {
    kind: 'map',
    shape: { key, value },
    e: (w, v) => {
      let n = length.e(w, v.size)
      for (const [k, val] of v) n += key.e(w, k as any) + value.e(w, val as any)
      return n
    },
    d: (r) => {
      const len = length.d(r)
      const result = new Map<any, any>()
      for (let i = 0; i < len; i++) result.set(r.decode(key, i), r.decode(value, i))
      return result
    },
  }
}

export type SetCodec<T> = Shape<'set', { item: Codec<T> }> & Codec<Set<Decoded<T>>, Set<Encodable<T>>>
/** Creates a codec for a `Set`, prefixed by the set's size. */
export const set = <T>(item: Codec<T>, p?: LenOpt): SetCodec<T> => {
  const lc = p?.length ?? varint()
  return {
    kind: 'set',
    shape: { item },
    e: (w, v) => {
      let n = lc.e(w, v.size)
      for (const it of v) n += item.e(w, it as any)
      return n
    },
    d: (r) => {
      const len = lc.d(r)
      const result = new Set<any>()
      for (let i = 0; i < len; i++) result.add(r.decode(item, i) as any)
      return result
    },
  }
}

/** Defers construction of an inner codec until first use, enabling recursive (self-referential) schemas. */
export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
  let inner: Codec<D, E> | undefined
  const get = () => (inner ??= fn())
  return {
    e: (w, v) => get().e(w, v),
    d: (r) => get().d(r) as D,
  }
}

/** Creates a codec for a dynamic-sized JSON encoded string. */
export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any
