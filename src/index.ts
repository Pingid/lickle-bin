/**
 * Shared encoder/decoder. Exported for reuse by `multiplexer`,
 * `replicator`, and `peer-network`, which all share the same UTF-8
 * conversion path.
 */
export const _te = new TextEncoder()
export const _td = new TextDecoder()

/** Flattens a type for readability. */
export type Compute<T> = { [K in keyof T]: T[K] } & {}

/** A buffer with a position pointer. */
export type Cursor = { buf: Uint8Array; pos: number }
/** Writes bytes to a buffer, returning the number of bytes written. */
export type Writer = { write: (size: number, fn: (dv: DataView, offset: number) => void) => number }
/** Reads bytes from a buffer. */
export type Reader = { read: <R>(size: number, fn: (dv: DataView, offset: number, end: number) => R) => R }

/** Encodes a value, returning the number of bytes written. */
export type Encoder<E> = { e: (writer: Writer, value: E) => number }
/** Decodes a value. */
export type Decoder<D> = { d: (reader: Reader) => D }

/** Combined encoder/decoder. */
export type BinCodec<D, E = D> = Decoder<D> & Encoder<E>

/** Codec with fixed byte size. */
export type Fixed<S extends number, D, E = D> = BinCodec<D, E> & { s: S }
/** Codec with dynamic byte size. */
export type Dynamic<D, E = D> = BinCodec<D, E> & { s: (s: E) => number }
/** Codec for a literal value that is not stored in the buffer. */
export type Literal<V> = Fixed<0, V> & { value: V }
/** Codec with schema metadata and fixed byte size. */
export type FixedSchema<S, D, E = D> = Fixed<number, D, E> & { schema: S }
/** Codec with schema metadata and dynamic byte size. */
export type DynamicSchema<S, D, E = D> = Dynamic<D, E> & { schema: S }

/** Codec for optional values. */
export type Optional<D, E = D> = Dynamic<D, E> & { optional: true }

/** Any supported codec type. */
export type BinCode<D, E = D> = Fixed<number, D, E> | Dynamic<D, E>

/** Extracts codec's decoded and encoded types. */
export type Infer<T> = T extends BinCodec<infer D, infer E> ? { decode: D; encode: E } : never

/** Counting writer: `write(n)` returns `n` and ignores the callback. Used to derive `s` from `e`. */
const cw: Writer = { write: (n) => n }

/** Recording writer op: a (size, fn) pair captured for later replay. */
type Op = { n: number; fn: (dv: DataView, o: number) => void }

/** Recording writer: captures `(n, fn)` ops and a running total for later replay. */
const rw = (): Writer & { ops: Op[]; total: number } => {
  const ops: Op[] = []
  let total = 0
  return {
    write(n, fn) {
      ops.push({ n, fn })
      total += n
      return n
    },
    get ops() {
      return ops
    },
    get total() {
      return total
    },
  } as Writer & { ops: Op[]; total: number }
}

/** Wraps a `BinCodec` into a `DynamicSize` codec, deriving `s` from running `e` against a counting writer. */
const dyn = <D, E = D>(c: BinCodec<D, E>): Dynamic<D, E> => ({ ...c, s: (v) => c.e(cw, v) })

/** Codec for a fixed-size 8-bit unsigned integer. */
export const Uint8: Fixed<1, number> = {
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setUint8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getUint8(o)),
}
/** Creates a codec for an 8-bit unsigned integer. */
export const uint8: {
  (): Fixed<1, number>
  <const O extends number = number>(): Fixed<1, O>
} = () => Uint8

/** Codec for a fixed-size 16-bit unsigned integer. */
export const Uint16: Fixed<2, number> = {
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setUint16(o, v)),
  d: (r) => r.read(2, (dv, o) => dv.getUint16(o)),
}
/** Creates a codec for a 16-bit unsigned integer. */
export const uint16: {
  (): Fixed<2, number>
  <const O extends number = number>(): Fixed<2, O>
} = () => Uint16

/** Codec for a fixed-size 32-bit unsigned integer. */
export const Uint32: Fixed<4, number> = {
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setUint32(o, v)),
  d: (r) => r.read(4, (dv, o) => dv.getUint32(o)),
}
/** Creates a codec for a 32-bit unsigned integer. */
export const uint32: {
  (): Fixed<4, number>
  <const O extends number = number>(): Fixed<4, O>
} = () => Uint32

/** Codec for a fixed-size 8-bit signed integer. */
export const Int8: Fixed<1, number> = {
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setInt8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getInt8(o)),
}
/** Creates a codec for an 8-bit signed integer. */
export const int8: {
  (): Fixed<1, number>
  <const O extends number = number>(): Fixed<1, O>
} = () => Int8

/** Codec for a fixed-size 16-bit signed integer. */
export const Int16: Fixed<2, number> = {
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setInt16(o, v)),
  d: (r) => r.read(2, (dv, o) => dv.getInt16(o)),
}
/** Creates a codec for a 16-bit signed integer. */
export const int16: {
  (): Fixed<2, number>
  <const O extends number = number>(): Fixed<2, O>
} = () => Int16

/** Codec for a fixed-size 32-bit signed integer. */
export const Int32: Fixed<4, number> = {
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setInt32(o, v)),
  d: (r) => r.read(4, (dv, o) => dv.getInt32(o)),
}
/** Creates a codec for a 32-bit signed integer. */
export const int32: {
  (): Fixed<4, number>
  <const O extends number = number>(): Fixed<4, O>
} = () => Int32

/** Codec for a fixed-size 32-bit float. */
export const Float32: Fixed<4, number> = {
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setFloat32(o, v)),
  d: (r) => r.read(4, (dv, o) => dv.getFloat32(o)),
}
/** Creates a codec for a 32-bit float. */
export const float32: {
  (): Fixed<4, number>
  <const O extends number = number>(): Fixed<4, O>
} = () => Float32

/** Codec for a fixed-size 64-bit float. */
export const Float64: Fixed<8, number> = {
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setFloat64(o, v)),
  d: (r) => r.read(8, (dv, o) => dv.getFloat64(o)),
}
/** Creates a codec for a 64-bit float. */
export const float64: {
  (): Fixed<8, number>
  <const O extends number = number>(): Fixed<8, O>
} = () => Float64

/** Codec for a fixed-size 64-bit signed BigInt. */
export const BigInt64: Fixed<8, bigint> = {
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setBigInt64(o, v)),
  d: (r) => r.read(8, (dv, o) => dv.getBigInt64(o)),
}
/** Creates a codec for a 64-bit signed BigInt. */
export const bigInt64: {
  (): Fixed<8, bigint>
  <const O extends bigint = bigint>(): Fixed<8, O>
  (p: { cast: 'number' }): Fixed<8, number>
  <const O extends number>(p: { cast: 'number' }): Fixed<8, O>
} = (p?: { cast?: 'number' }) => {
  if (p?.cast === 'number') {
    const tp: Fixed<8, number> = {
      s: 8,
      e: (w, v) => w.write(8, (dv, o) => dv.setBigInt64(o, BigInt(v))),
      d: (r) => r.read(8, (dv, o) => Number(dv.getBigInt64(o))),
    }
    return tp as any
  }
  return BigInt64
}

/** Codec for a fixed-size 64-bit unsigned BigInt. */
export const BigUint64: Fixed<8, bigint> = {
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setBigUint64(o, v)),
  d: (r) => r.read(8, (dv, o) => dv.getBigUint64(o)),
}
/** Creates a codec for a 64-bit unsigned BigInt. */
export const bigUint64: {
  (): Fixed<8, bigint>
  <const O extends bigint = bigint>(): Fixed<8, O>
  (p: { cast: 'number' }): Fixed<8, number>
  <const O extends number>(p: { cast: 'number' }): Fixed<8, O>
} = (p?: { cast?: 'number' }) => {
  if (p?.cast === 'number') {
    const tp: Fixed<8, number> = {
      s: 8,
      e: (w, v) => w.write(8, (dv, o) => dv.setBigUint64(o, BigInt(v))),
      d: (r) => r.read(8, (dv, o) => Number(dv.getBigUint64(o))),
    }
    return tp as any
  }
  return BigUint64
}

/** Codec for a boolean value, encoded as a single byte. */
export const Bool: Fixed<1, boolean> = {
  s: Uint8.s,
  e: (w, v) => Uint8.e(w, v ? 1 : 0),
  d: (r) => Uint8.d(r) === 1,
}
/** Creates a codec for a boolean value. */
export const bool = (): Fixed<1, boolean> => Bool

/** Returns a Uint8Array view onto a DataView's range, without copying. */
const _u8 = (dv: DataView, o: number, n: number) => new Uint8Array(dv.buffer, dv.byteOffset + o, n)

/** Pure UTF-8 byte counter — no allocation, no encoding. */
const _measureUtf8 = (s: string): number => {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n += 1
    else if (c < 0x800) n += 2
    else if (c >= 0xd800 && c <= 0xdbff) {
      // Surrogate pair → U+10000..U+10FFFF → 4 bytes; lone high surrogate → U+FFFD → 3 bytes
      const next = s.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        n += 4
        i++
      } else n += 3
    } else n += 3
  }
  return n
}

/** Builds a length-prefixed UTF-8 string codec using the provided length codec. */
const lpUtf8 = (length: Fixed<number, number> | Dynamic<number>): Dynamic<string> =>
  dyn({
    e: (w, v) => {
      const n = _measureUtf8(v)
      return length.e(w, n) + w.write(n, (dv, o) => _te.encodeInto(v, _u8(dv, o, n)))
    },
    d: (r) => r.read(length.d(r), (dv, o, e) => _td.decode(_u8(dv, o, e - o))),
  })

/** Codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const Utf8: Dynamic<string> = lpUtf8(Uint32)

/** Creates a codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const utf8: {
  (): Dynamic<string>
  <const O extends string = string>(): Dynamic<O>
  <const N extends number = number>(p: { fixed: N }): Fixed<N, string>
  <const O extends string = string, N extends number = number>(p: { fixed: N }): Fixed<N, O>
  (p: { length: Fixed<number, number> | Dynamic<number> }): Dynamic<string>
  <const O extends string = string>(p: { length: Fixed<number, number> | Dynamic<number> }): Dynamic<O>
} = (p?: { fixed?: number; length?: Fixed<number, number> | Dynamic<number> }) => {
  if (typeof p?.fixed === 'number') {
    const n = p.fixed
    const tp: Fixed<number, string> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => _u8(dv, o, n).set(_te.encode(v))),
      d: (r) => r.read(n, (dv, o) => _td.decode(_u8(dv, o, n)).replace(/\0+$/, '')),
    }
    return tp as any
  }
  if (p?.length) return lpUtf8(p.length) as any
  return Utf8
}

/** Creates a codec for a dynamic-sized JSON encoded string. */
export const json = <T>(): Dynamic<T, T> =>
  dyn({
    e: (w, v) => {
      const s = JSON.stringify(v)
      const n = _measureUtf8(s)
      return Uint32.e(w, n) + w.write(n, (dv, o) => _te.encodeInto(s, _u8(dv, o, n)))
    },
    d: (r) => JSON.parse(Utf8.d(r)) as T,
  })

/** Builds a length-prefixed byte array codec using the provided length codec. */
const lpBytes = (length: Fixed<number, number> | Dynamic<number>): Dynamic<Uint8Array> =>
  dyn({
    e: (w, v) => length.e(w, v.length) + w.write(v.length, (dv, o) => _u8(dv, o, v.length).set(v)),
    d: (r) => r.read(length.d(r), (dv, o, e) => _u8(dv, o, e - o).slice()),
  })

/** Codec for a dynamic or fixed-size byte array. */
export const Bytes: Dynamic<Uint8Array> = lpBytes(Uint32)

/** Creates a codec for a dynamic or fixed-size byte array. */
export const bytes: {
  (): Dynamic<Uint8Array>
  <const N extends number = number>(p: { fixed: N }): Fixed<N, Uint8Array>
  (p: { length: Fixed<number, number> | Dynamic<number> }): Dynamic<Uint8Array>
} = (p?: { fixed?: number; length?: Fixed<number, number> | Dynamic<number> }) => {
  if (typeof p?.fixed === 'number') {
    const n = p.fixed
    const tp: Fixed<number, Uint8Array> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => _u8(dv, o, n).set(v)),
      d: (r) => r.read(n, (dv, o) => _u8(dv, o, n).slice()),
    }
    return tp as any
  }
  if (p?.length) return lpBytes(p.length)
  return Bytes
}

/** Creates a zero-sized codec for a literal value that is not stored in the buffer. */
export const literal = <const O>(value: O): Literal<O> => ({
  s: 0,
  e: () => 0,
  d: () => value,
  value,
})

/** Wraps a codec to make its value optional, prefixed by a byte indicating presence. Note null is not undefined should use nullable instead. */
export const optional = <D, E = D>(inner: BinCode<D, E>): Optional<D | undefined, E | undefined> => ({
  ...dyn<D | undefined, E | undefined>({
    e: (w, v) => (typeof v === 'undefined' ? Uint8.e(w, 0) : Uint8.e(w, 1) + inner.e(w, v)),
    d: (r) => (Uint8.d(r) === 0 ? undefined : inner.d(r)),
  }),
  optional: true,
})

/** Wraps a codec to make its value nullable, prefixed by a byte indicating presence. */
export const nullable = <D, E = D>(inner: BinCode<D, E>): Dynamic<D | null, E | null> =>
  dyn({
    e: (w, v) => (v === null ? Uint8.e(w, 0) : Uint8.e(w, 1) + inner.e(w, v)),
    d: (r) => (Uint8.d(r) === 0 ? null : inner.d(r)!),
  })

// ---------------- Structural ----------------

/** Creates a dynamic-length codec for a list of items, prefixed by the list's length. */
export const list = <S extends BinCode<any, any>>(
  inner: S,
  p?: { length?: Fixed<number, number> | Dynamic<number> },
): DynamicSchema<S, Infer<S>['decode'][], Infer<S>['encode'][]> => {
  const length = p?.length ?? Uint32
  return {
    schema: inner,
    ...dyn({
      e: (w, v) => {
        let n = length.e(w, v.length)
        for (const item of v) n += inner.e(w, item)
        return n
      },
      d: (r) => {
        const results = new Array(length.d(r))
        for (let i = 0; i < results.length; i++) results[i] = inner.d(r)
        return results
      },
    }),
  }
}

/** Creates a fixed-size codec for a fixed-length array of fixed-size items, with no length prefix. */
export const array = <S extends Fixed<any, any>, L extends number = number>(
  len: L,
  inner: S,
): Fixed<number, Infer<S>['decode'][] & { length: L }, Infer<S>['encode'][] & { length: L }> => ({
  s: len * inner.s,
  e: (w, v) => {
    let n = 0
    for (let i = 0; i < len; i++) n += inner.e(w, v[i]!)
    return n
  },
  d: (r) => {
    const results = new Array(len)
    for (let i = 0; i < len; i++) results[i] = inner.d(r)
    return results as any
  },
})

type StructDecode<O> = Compute<
  {
    -readonly [K in keyof O as O[K] extends Optional<any> ? K : never]?: Infer<O[K]>['decode']
  } & { -readonly [K in keyof O as O[K] extends Optional<any> ? never : K]: Infer<O[K]>['decode'] }
>
type StructEncode<O> = Compute<
  {
    -readonly [K in keyof O as O[K] extends Optional<any> ? K : never]?: Infer<O[K]>['encode']
  } & { -readonly [K in keyof O as O[K] extends Optional<any> ? never : K]: Infer<O[K]>['encode'] }
>
/** Creates a codec for an object from a shape of codecs. */
export const struct: {
  <const T extends Record<string, Fixed<number, any, any>>>(shape: T): FixedSchema<T, StructDecode<T>, StructEncode<T>>
  <const T extends Record<string, BinCode<any>>>(shape: T): DynamicSchema<T, StructDecode<T>, StructEncode<T>>
} = (shape: Record<string, BinCode<any>>): any => {
  const ks = Object.keys(shape)
  const fixed = ks.every((k) => typeof shape[k]!.s === 'number')
  const total = fixed ? ks.reduce((a, k) => a + (shape[k]!.s as number), 0) : 0
  const c = {
    e: (w: Writer, v: any) => {
      let n = 0
      for (const k of ks) n += shape[k]!.e(w, v[k])
      return n
    },
    d: (r: Reader) => {
      const o: any = {}
      for (const k of ks) o[k] = shape[k]!.d(r)
      return o
    },
  }
  return { schema: shape, ...(fixed ? { ...c, s: total } : dyn(c)) }
}

/** Creates a codec for a partial object, where some fields may be missing. */
export const partial = <S extends Record<string, any>, D, E = D>(
  inner: FixedSchema<S, D, E> | DynamicSchema<S, D, E>,
): DynamicSchema<{ [K in keyof S]: Optional<Infer<S[K]>['encode'], Infer<S[K]>['decode']> }, Partial<D>, Partial<E>> =>
  struct(Object.fromEntries(Object.entries(inner.schema).map(([key, value]) => [key, optional(value)]))) as any

type UnionToIntersection<U> = (U extends any ? (x: U) => void : never) extends (x: infer I) => void ? I : never

/** Creates a codec for the intersection of multiple struct schemas. */
export const intersection: {
  <T extends FixedSchema<Record<string, Fixed<number, any, any>>, any, any>[]>(
    schemas: T,
  ): FixedSchema<
    Compute<UnionToIntersection<T[number]['schema']>>,
    StructDecode<Compute<UnionToIntersection<T[number]['schema']>>>,
    StructEncode<Compute<UnionToIntersection<T[number]['schema']>>>
  >
  <T extends (FixedSchema<any, any, any> | DynamicSchema<any, any, any>)[]>(
    schemas: T,
  ): DynamicSchema<
    Compute<UnionToIntersection<T[number]['schema']>>,
    StructDecode<Compute<UnionToIntersection<T[number]['schema']>>>,
    StructEncode<Compute<UnionToIntersection<T[number]['schema']>>>
  >
} = (schemas: (FixedSchema<any, any, any> | DynamicSchema<any, any, any>)[]): any => {
  return struct(Object.fromEntries(schemas.map((s) => Object.entries(s.schema)).flat()) as any) as any
}

/** Creates a codec for a fixed-length array with elements of specific types. */
export const tuple: {
  <const T extends Fixed<number, any, any>[]>(
    ...shape: T
  ): FixedSchema<T, { [K in keyof T]: Infer<T[K]>['decode'] }, { [K in keyof T]: Infer<T[K]>['encode'] }>
  <const T extends BinCode<any>[]>(
    ...shape: T
  ): DynamicSchema<T, { [K in keyof T]: Infer<T[K]>['decode'] }, { [K in keyof T]: Infer<T[K]>['encode'] }>
} = (...shape: BinCode<any>[]): any => {
  const fixed = shape.every((c) => typeof c.s === 'number')
  const total = fixed ? shape.reduce((a, c) => a + (c.s as number), 0) : 0
  const c = {
    e: (w: Writer, v: any[]) => {
      let n = 0
      for (let i = 0; i < shape.length; i++) n += shape[i]!.e(w, v[i])
      return n
    },
    d: (r: Reader) => {
      const result: any = []
      for (let i = 0; i < shape.length; i++) result.push(shape[i]!.d(r))
      return result
    },
  }
  return { schema: shape, ...(fixed ? { ...c, s: total } : dyn(c)) }
}

/** Creates a codec for a `Map`, prefixed by the map's size, with separate codecs for keys and values. */
export const map = <KD, VD, KE = KD, VE = VD>(
  key: BinCode<KD, KE>,
  value: BinCode<VD, VE>,
  p?: { length?: Fixed<number, number> | Dynamic<number> },
): DynamicSchema<{ key: BinCode<KD, KE>; value: BinCode<VD, VE> }, Map<KD, VD>, Map<KE, VE>> => {
  const length = p?.length ?? Uint32
  return {
    schema: { key, value },
    ...dyn({
      e: (w, v) => {
        let n = length.e(w, v.size)
        for (const [k, val] of v) n += key.e(w, k) + value.e(w, val)
        return n
      },
      d: (r) => {
        const len = length.d(r)
        const result = new Map<KD, VD>()
        for (let i = 0; i < len; i++) result.set(key.d(r), value.d(r))
        return result
      },
    }),
  }
}

/** Creates a codec for a `Set`, prefixed by the set's size. */
export const set = <D, E = D>(
  inner: BinCode<D, E>,
  p?: { length?: Fixed<number, number> | Dynamic<number> },
): DynamicSchema<BinCode<D, E>, Set<D>, Set<E>> => {
  const length = p?.length ?? Uint32
  return {
    schema: inner,
    ...dyn({
      e: (w, v) => {
        let n = length.e(w, v.size)
        for (const item of v) n += inner.e(w, item)
        return n
      },
      d: (r) => {
        const len = length.d(r)
        const result = new Set<D>()
        for (let i = 0; i < len; i++) result.add(inner.d(r))
        return result
      },
    }),
  }
}

/** Creates a codec for a tagged union, prefixed by a byte indicating the type. */
export function tagged<const T extends Record<string, BinCode<any>>>(
  shape: T,
): DynamicSchema<
  T,
  { [K in keyof T]: [K, Infer<T[K]>['decode']] }[keyof T],
  { [K in keyof T]: [K, Infer<T[K]>['encode']] }[keyof T]
> {
  const keys = Object.keys(shape) as (keyof T)[]
  return {
    schema: shape,
    ...dyn<
      { [K in keyof T]: [K, Infer<T[K]>['decode']] }[keyof T],
      { [K in keyof T]: [K, Infer<T[K]>['encode']] }[keyof T]
    >({
      e: (w, [tag, value]) => Uint8.e(w, keys.indexOf(tag as keyof T)) + shape[tag as keyof T]!.e(w, value),
      d: (r) => {
        const tag = Uint8.d(r)
        return [keys[tag]!, shape[keys[tag]!]!.d(r)] as any
      },
    }),
  }
}

/** Creates a codec for a discriminated union, prefixed by a byte indicating the type. */
export const discriminated = <
  T extends string,
  S extends (FixedSchema<{ [K in T]: Literal<any> }, any, any> | DynamicSchema<{ [K in T]: Literal<any> }, any, any>)[],
>(
  tag: T,
  schema: S,
): DynamicSchema<S, Infer<S[number]>['decode'], Infer<S[number]>['encode']> => {
  const keys = schema.map((s) => s.schema[tag].value)
  return {
    schema,
    ...dyn<Infer<S[number]>['decode'], Infer<S[number]>['encode']>({
      e: (w, v) => {
        const idx = keys.indexOf((v as any)[tag])
        return Uint8.e(w, idx) + schema[idx]!.e(w, v)
      },
      d: (r) => schema[Uint8.d(r)]!.d(r),
    }),
  }
}

/**
 * Wraps an inner codec with a pair of mapping functions, producing a codec
 * for the outer type. Preserves the inner codec's fixed/dynamic-ness.
 *
 * Use this to round-trip rich runtime types through a primitive wire format
 * (e.g. `Date` <-> `number`, `Map` <-> array of tuples, branded ids, etc.).
 *
 * @example Date as a 64-bit float (millis since epoch)
 * ```ts
 * const date = b.transform(b.float64(), {
 *   encode: (d: Date) => d.getTime(),
 *   decode: (n) => new Date(n),
 * })
 * b.decode(date, b.encode(date, new Date())) // Date
 * ```
 *
 * @example Set<string> as an array of strings
 * ```ts
 * const set = b.transform(b.list(b.utf8()), {
 *   encode: (s: Set<string>) => [...s],
 *   decode: (a) => new Set(a),
 * })
 * ```
 */
export const transform: {
  <const N extends number, O, I>(inner: Fixed<N, I>, fn: { encode: (v: O) => I; decode: (v: I) => O }): Fixed<N, O>
  <O, I>(inner: BinCode<I>, fn: { encode: (v: O) => I; decode: (v: I) => O }): Dynamic<O>
} = (inner: BinCode<any>, fn: { encode: (v: any) => any; decode: (v: any) => any }): any => {
  const c = {
    e: (w: Writer, v: any) => inner.e(w, fn.encode(v)),
    d: (r: Reader) => fn.decode(inner.d(r)),
  }
  return typeof inner.s === 'number' ? { ...c, s: inner.s } : dyn(c)
}

/**
 * Defers construction of an inner codec until first use, enabling recursive
 * (self-referential) schemas. The thunk is invoked once and the result cached.
 *
 * Lazy codecs are always treated as dynamic-size: the inner codec is not
 * available at definition time so a numeric `.s` cannot be exposed.
 *
 * @example Recursive tree
 * ```ts
 * type Tree = { value: number; children: Tree[] }
 * const tree: b.BinCode<Tree> = b.lazy(() =>
 *   b.struct({ value: b.uint32(), children: b.list(tree) }),
 * )
 * b.decode(tree, b.encode(tree, { value: 1, children: [{ value: 2, children: [] }] }))
 * ```
 *
 * @example Mutually recursive schemas
 * ```ts
 * const a: b.BinCode<A> = b.lazy(() => b.struct({ tag: b.literal('a'), child: b.optional(bRef) }))
 * const bRef: b.BinCode<B> = b.lazy(() => b.struct({ tag: b.literal('b'), child: b.optional(a) }))
 * ```
 */
export const lazy = <D, E = D>(fn: () => BinCode<D, E>): Dynamic<D, E> => {
  let inner: BinCode<D, E> | undefined
  const get = () => (inner ??= fn())
  return dyn({
    e: (w, v) => get().e(w, v),
    d: (r) => get().d(r) as D,
  })
}

/**
 * Creates a writer for assembling binary data.
 *
 * - When `size` is provided, the writer pre-allocates a single contiguous
 *   `Uint8Array` of that size. Use this when the total byte count is known up
 *   front (e.g. via a `FixedSize` codec's `.s`) — it's the fastest path and
 *   avoids any intermediate allocation.
 * - When `size` is omitted, the writer keeps a list of per-write chunks and
 *   concatenates them on `flush()`. Use this when the total length is unknown
 *   ahead of time.
 *
 * The returned object is a {@link Writer} plus a `flush()` method that
 *  yields the assembled `Uint8Array`. Each call to `write` returns the number
 *  of bytes it wrote.
 *
 * @example Pre-allocated for a fixed-size codec
 * ```ts
 * const c = b.struct({ a: b.uint8(), b: b.uint16() }) // c.s === 3
 * const w = b.writer(c.s)
 * c.e(w, { a: 0xff, b: 0x1234 })
 * w.flush() // Uint8Array([0xff, 0x12, 0x34])
 * ```
 *
 * @example Dynamic when size is unknown
 * ```ts
 * const w = b.writer()
 * b.uint8().e(w, 1)
 * b.utf8().e(w, 'hi')
 * w.flush() // 1 byte + 4-byte length prefix + "hi"
 * ```
 */
export const writer = (size?: number): Writer & { flush: () => Uint8Array } => {
  // Pre-sized path unchanged — already optimal.
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    const dv = new DataView(buf.buffer)
    let pos = 0
    return {
      write: (n, fn) => {
        fn(dv, pos)
        pos += n
        return n
      },
      flush: () => buf,
    }
  }

  // Dynamic path: one buffer, doubled on demand.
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

/**
 * Creates a reader for parsing binary data from a `Uint8Array`.
 *
 * The reader exposes the underlying `buf` plus a mutable `pos` cursor that
 * advances after each `read` call. Pass `offset` to start reading at any
 * non-zero position — useful for skipping framing headers or decoding a
 * region in the middle of a larger buffer.
 *
 * @example Decoding from the start
 * ```ts
 * const enc = b.encode(b.uint32(), 0xdeadbeef)
 * const r = b.reader(enc)
 * b.uint32().d(r) // 0xdeadbeef
 * r.pos           // 4
 * ```
 *
 * @example Decoding from a non-zero offset
 * ```ts
 * const padded = new Uint8Array([0, 0, 0, 0, 0xde, 0xad, 0xbe, 0xef])
 * const r = b.reader(padded, 4)
 * b.uint32().d(r) // 0xdeadbeef
 * ```
 */
export const reader = (buf: Uint8Array, offset: number = 0): Reader & Cursor => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  return {
    buf,
    pos: offset,
    read<T>(n: number, fn: (dv: DataView, o: number, e: number) => T) {
      const t = fn(dv, this.pos, this.pos + n)
      this.pos += n
      return t
    },
  }
}

/**
 * Encodes a value into a `Uint8Array` using the provided codec.
 *
 * If `w` is omitted, a writer is created automatically. When the codec has a
 * fixed size (`typeof bincode.s === 'number'`), the writer pre-allocates a
 * single buffer of that size. Otherwise it falls back to chunked allocation.
 *
 * Pass an explicit `w` when you want to write into a buffer you control —
 * e.g. to share allocation across multiple encodings, or to encode into a
 * larger framing buffer.
 *
 * @example Basic round-trip
 * ```ts
 * const c = b.struct({ id: b.uint32(), name: b.utf8() })
 * const bytes = b.encode(c, { id: 42, name: 'alice' })
 * b.decode(c, bytes) // { id: 42, name: 'alice' }
 * ```
 *
 * @example Reusing a writer
 * ```ts
 * const w = b.writer(c.s)         // pre-allocated for a fixed codec
 * b.encode(c, value, w)
 * ```
 */
export const encode = <T>(bincode: BinCode<T>, value: T, w?: Writer & { flush: () => Uint8Array }): Uint8Array => {
  if (typeof bincode.s === 'number') {
    w ??= writer(bincode.s)
    bincode.e(w, value)
  } else {
    const p = prepare(bincode, value)
    w ??= writer(p.size)
    p.write(w)
  }
  return w.flush()
}

/**
 * Single-pass encode + measure. Captures the encode work once and returns the
 * total `size` plus a `write` function that replays the captured bytes into any
 * writer. Use when you need both the size AND the encoded bytes (e.g. for
 * length-prefixed framing or shared buffer allocation) — this avoids the double
 * encode that `s(v)` followed by `e(w, v)` would otherwise incur for codecs
 * like `utf8` and `json`.
 *
 * For fixed-size codecs `prepare` short-circuits and returns the static size
 * with a `write` that simply calls `e` once.
 *
 * @example
 * ```ts
 * const p = b.prepare(b.utf8(), 'hello')
 * const out = new Uint8Array(p.size)
 * p.write(b.writer(p.size))
 * ```
 */
export const prepare = <T>(c: BinCode<T>, v: T): { size: number; write: (w: Writer) => number } => {
  if (typeof c.s === 'number') return { size: c.s, write: (w) => c.e(w, v) }
  const r = rw()
  c.e(r, v)
  return {
    size: r.total,
    write: (w) => {
      let n = 0
      for (const op of r.ops) n += w.write(op.n, op.fn)
      return n
    },
  }
}

/**
 * Decodes a value from a `Uint8Array` using the provided codec.
 *
 * Pass `offset` to start decoding at any non-zero position in the buffer —
 * useful when the value is preceded by a header or framing bytes you want
 * to skip.
 *
 * @example Basic decode
 * ```ts
 * const c = b.struct({ a: b.uint8(), b: b.uint16() })
 * const bytes = b.encode(c, { a: 7, b: 0x1234 })
 * b.decode(c, bytes) // { a: 7, b: 0x1234 }
 * ```
 *
 * @example Decoding past a header
 * ```ts
 * const padded = new Uint8Array(bytes.length + 5)
 * padded.set(bytes, 5)
 * b.decode(c, padded, 5) // { a: 7, b: 0x1234 }
 * ```
 */
export const decode = <T>(bincode: BinCode<T>, value: Uint8Array, offset: number = 0): T =>
  bincode.d(reader(value, offset)) as T

/**
 * Reads a sequence of values from a reader using the provided codecs.
 *
 * Each codec is applied in order; the reader's `pos` advances after each.
 * Returns a tuple `[reader, ...values]`, with the reader first so it can be
 * threaded into a follow-up `read` call.
 *
 * Useful for decoding heterogeneous fields stored back-to-back without
 * wrapping them in a `struct`/`tuple` codec.
 *
 * @example Read multiple values inline
 * ```ts
 * const r = b.reader(buf)
 * const [, version, payload] = b.read(r, b.uint8(), b.utf8())
 * ```
 *
 * @example Continue reading from the same cursor
 * ```ts
 * const r = b.reader(buf)
 * const [, header] = b.read(r, b.uint32())
 * const [, body]   = b.read(r, b.bytes()) // r.pos picks up where the first read left off
 * ```
 */
export const read = <const A extends BinCode<any, any>[], R extends Reader>(
  reader: R,
  ...codes: A
): [R, ...{ [K in keyof A]: Infer<A[K]>['decode'] }] => {
  const result: any = [reader]
  for (let i = 0; i < codes.length; i++) {
    result.push(codes[i]!.d(reader))
  }
  return result as any
}

/**
 * Writes a value to a writer using the provided codec, returning the writer
 * so calls can be chained.
 *
 * Lower-level than {@link encode} — `write` does not allocate or flush; it
 * just appends bytes to an existing writer. Pair it with {@link read} when
 * you want to lay out heterogeneous fields back-to-back.
 *
 * @example Compose a buffer from multiple codecs
 * ```ts
 * const w = b.writer()
 * b.write(w, b.uint8(), 1)
 * b.write(w, b.utf8(), 'hi')
 * const buf = w.flush()
 * ```
 *
 * @example Round-trip with `read`
 * ```ts
 * const w = b.writer()
 * b.write(w, b.uint8(), 1)
 * b.write(w, b.utf8(), 'hi')
 * const [, n, s] = b.read(b.reader(w.flush()), b.uint8(), b.utf8())
 * ```
 */
export const write = <E, W extends Writer>(writer: W, codec: Encoder<E>, value: E): W => {
  codec.e(writer, value)
  return writer
}
