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
/** Writes bytes to a buffer. */
export type Writer = { write: (size: number, fn: (dv: DataView, offset: number) => void) => void }
/** Reads bytes from a buffer. */
export type Reader = { read: <R>(size: number, fn: (dv: DataView, offset: number, end: number) => R) => R }

/** Encodes a value. */
export type Encoder<E> = { e: (writer: Writer, value: E) => void }
/** Decodes a value. */
export type Decoder<D> = { d: (reader: Reader) => D }

/** Combined encoder/decoder. */
export type BinCodec<D, E = D> = Decoder<D> & Encoder<E>

/** Codec with fixed byte size. */
export type FixedSize<S extends number, D, E = D> = BinCodec<D, E> & { s: S }
/** Codec with dynamic byte size. */
export type DynamicSize<D, E = D> = BinCodec<D, E> & { s: (s: E) => number }
/** Codec for optional values. */
export type Optional<D, E = D> = DynamicSize<D | undefined, E | undefined> & { optional: true }
/** Codec for a literal value that is not stored in the buffer. */
export type Literal<V> = FixedSize<0, V> & { value: V }
/** Codec with schema metadata and fixed byte size. */
export type SchemaFixed<S, D, E = D> = FixedSize<number, D, E> & { schema: S }
/** Codec with schema metadata and dynamic byte size. */
export type SchemaDynamic<S, D, E = D> = DynamicSize<D, E> & { schema: S }

/** Any supported codec type. */
export type BinCode<D, E = D> = FixedSize<number, D, E> | DynamicSize<D, E> | Optional<D, E>

/** Extracts codec's decoded and encoded types. */
export type Infer<T> = T extends BinCodec<infer D, infer E> ? { decode: D; encode: E } : never

/** Calculates the byte size of a value using its codec. */
const size = <E, N extends number = number>(codec: FixedSize<N, any, E> | DynamicSize<any, E>, value: E) =>
  (typeof codec.s === 'function' ? codec.s(value) : codec.s) as N

/** Codec for a fixed-size 8-bit unsigned integer. */
export const Uint8: FixedSize<1, number> = {
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setUint8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getUint8(o)),
}
/** Creates a codec for an 8-bit unsigned integer. */
export const uint8: {
  (): FixedSize<1, number>
  <const O extends number = number>(): FixedSize<1, O>
} = () => Uint8

/** Codec for a fixed-size 16-bit unsigned integer. */
export const Uint16: FixedSize<2, number> = {
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setUint16(o, v)),
  d: (r) => r.read(2, (dv, o) => dv.getUint16(o)),
}
/** Creates a codec for a 16-bit unsigned integer. */
export const uint16: {
  (): FixedSize<2, number>
  <const O extends number = number>(): FixedSize<2, O>
} = () => Uint16

/** Codec for a fixed-size 32-bit unsigned integer. */
export const Uint32: FixedSize<4, number> = {
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setUint32(o, v)),
  d: (r) => r.read(4, (dv, o) => dv.getUint32(o)),
}
/** Creates a codec for a 32-bit unsigned integer. */
export const uint32: {
  (): FixedSize<4, number>
  <const O extends number = number>(): FixedSize<4, O>
} = () => Uint32

/** Codec for a fixed-size 8-bit signed integer. */
export const Int8: FixedSize<1, number> = {
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setInt8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getInt8(o)),
}
/** Creates a codec for an 8-bit signed integer. */
export const int8: {
  (): FixedSize<1, number>
  <const O extends number = number>(): FixedSize<1, O>
} = () => Int8

/** Codec for a fixed-size 16-bit signed integer. */
export const Int16: FixedSize<2, number> = {
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setInt16(o, v)),
  d: (r) => r.read(2, (dv, o) => dv.getInt16(o)),
}
/** Creates a codec for a 16-bit signed integer. */
export const int16: {
  (): FixedSize<2, number>
  <const O extends number = number>(): FixedSize<2, O>
} = () => Int16

/** Codec for a fixed-size 32-bit signed integer. */
export const Int32: FixedSize<4, number> = {
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setInt32(o, v)),
  d: (r) => r.read(4, (dv, o) => dv.getInt32(o)),
}
/** Creates a codec for a 32-bit signed integer. */
export const int32: {
  (): FixedSize<4, number>
  <const O extends number = number>(): FixedSize<4, O>
} = () => Int32

/** Codec for a fixed-size 32-bit float. */
export const Float32: FixedSize<4, number> = {
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setFloat32(o, v)),
  d: (r) => r.read(4, (dv, o) => dv.getFloat32(o)),
}
/** Creates a codec for a 32-bit float. */
export const float32: {
  (): FixedSize<4, number>
  <const O extends number = number>(): FixedSize<4, O>
} = () => Float32

/** Codec for a fixed-size 64-bit float. */
export const Float64: FixedSize<8, number> = {
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setFloat64(o, v)),
  d: (r) => r.read(8, (dv, o) => dv.getFloat64(o)),
}
/** Creates a codec for a 64-bit float. */
export const float64: {
  (): FixedSize<8, number>
  <const O extends number = number>(): FixedSize<8, O>
} = () => Float64

/** Codec for a fixed-size 64-bit signed BigInt. */
export const BigInt64: FixedSize<8, bigint> = {
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setBigInt64(o, v)),
  d: (r) => r.read(8, (dv, o) => dv.getBigInt64(o)),
}
/** Creates a codec for a 64-bit signed BigInt. */
export const bigInt64: {
  (): FixedSize<8, bigint>
  <const O extends bigint = bigint>(): FixedSize<8, O>
  (p: { cast: 'number' }): FixedSize<8, number>
  <const O extends number>(p: { cast: 'number' }): FixedSize<8, O>
} = (p?: { cast?: 'number' }) => {
  if (p?.cast === 'number') {
    const tp: FixedSize<8, number> = {
      s: 8,
      e: (w, v) => w.write(8, (dv, o) => dv.setBigInt64(o, BigInt(v))),
      d: (r) => r.read(8, (dv, o) => Number(dv.getBigInt64(o))),
    }
    return tp as any
  }
  return BigInt64
}

/** Codec for a fixed-size 64-bit unsigned BigInt. */
export const BigUint64: FixedSize<8, bigint> = {
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setBigUint64(o, v)),
  d: (r) => r.read(8, (dv, o) => dv.getBigUint64(o)),
}
/** Creates a codec for a 64-bit unsigned BigInt. */
export const bigUint64: {
  (): FixedSize<8, bigint>
  <const O extends bigint = bigint>(): FixedSize<8, O>
  (p: { cast: 'number' }): FixedSize<8, number>
  <const O extends number>(p: { cast: 'number' }): FixedSize<8, O>
} = (p?: { cast?: 'number' }) => {
  if (p?.cast === 'number') {
    const tp: FixedSize<8, number> = {
      s: 8,
      e: (w, v) => w.write(8, (dv, o) => dv.setBigUint64(o, BigInt(v))),
      d: (r) => r.read(8, (dv, o) => Number(dv.getBigUint64(o))),
    }
    return tp as any
  }
  return BigUint64
}

/** Codec for a boolean value, encoded as a single byte. */
export const Bool: FixedSize<1, boolean> = {
  s: Uint8.s,
  e: (w, v) => Uint8.e(w, v ? 1 : 0),
  d: (r) => Uint8.d(r) === 1,
}
/** Creates a codec for a boolean value. */
export const bool = (): FixedSize<1, boolean> => Bool

/** Returns a Uint8Array view onto a DataView's range, without copying. */
const u8 = (dv: DataView, o: number, n: number) => new Uint8Array(dv.buffer, dv.byteOffset + o, n)

/** Codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const Utf8: DynamicSize<string> = {
  s: (v) => _te.encode(v).length + Uint32.s,
  e: (w, v) => {
    const b = _te.encode(v)
    Uint32.e(w, b.length)
    w.write(b.length, (dv, o) => u8(dv, o, b.length).set(b))
  },
  d: (r) => r.read(Uint32.d(r), (dv, o, e) => _td.decode(u8(dv, o, e - o))),
}

/** Creates a codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const utf8: {
  (): DynamicSize<string>
  <const O extends string = string>(): DynamicSize<O>
  <const N extends number = number>(p: { fixed: N }): FixedSize<N, string>
  <const O extends string = string, N extends number = number>(p: { fixed: N }): FixedSize<N, O>
} = (p?: { fixed?: number }) => {
  if (typeof p?.fixed === 'number') {
    const n = p.fixed
    const tp: FixedSize<number, string> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => u8(dv, o, n).set(_te.encode(v))),
      d: (r) => r.read(n, (dv, o) => _td.decode(u8(dv, o, n)).replace(/\0+$/, '')),
    }
    return tp as any
  }
  return Utf8
}

/** Creates a codec for a dynamic-sized JSON encoded string. */
export const json = <T>(): DynamicSize<T, T> => ({
  s: (v) => _te.encode(JSON.stringify(v)).length + Uint32.s,
  e: (w, v) => Utf8.e(w, JSON.stringify(v)),
  d: (r) => JSON.parse(Utf8.d(r)) as T,
})

/** Codec for a dynamic or fixed-size byte array. */
export const Bytes: DynamicSize<Uint8Array> = {
  s: (v) => v.length + Uint32.s,
  e: (w, v) => (Uint32.e(w, v.length), w.write(v.length, (dv, o) => u8(dv, o, v.length).set(v))),
  d: (r) => r.read(Uint32.d(r), (dv, o, e) => u8(dv, o, e - o).slice()),
}

/** Creates a codec for a dynamic or fixed-size byte array. */
export const bytes: {
  (): DynamicSize<Uint8Array>
  <const N extends number = number>(p: { fixed: N }): FixedSize<N, Uint8Array>
} = (p?: { fixed?: number }) => {
  if (typeof p?.fixed === 'number') {
    const n = p.fixed
    const tp: FixedSize<number, Uint8Array> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => u8(dv, o, n).set(v)),
      d: (r) => r.read(n, (dv, o) => u8(dv, o, n).slice()),
    }
    return tp as any
  }
  return Bytes
}

/** Creates a zero-sized codec for a literal value that is not stored in the buffer. */
export const literal = <const O>(value: O): Literal<O> => ({
  s: 0,
  e: () => {},
  d: () => value,
  value,
})

/** Wraps a codec to make its value optional, prefixed by a byte indicating presence. */
export const optional = <D, E = D>(inner: BinCode<D, E>): Optional<D, E> => ({
  optional: true,
  e: (w, v) => {
    if (typeof v === 'undefined') return Uint8.e(w, 0)
    Uint8.e(w, 1)
    return inner.e(w, v)
  },
  d: (r) => (Uint8.d(r) === 0 ? undefined : inner.d(r)),
  s: (v) => Uint8.s + (typeof v === 'undefined' ? 0 : size(inner, v)),
})

/** Wraps a codec to make its value nullable, prefixed by a byte indicating presence. */
export const nullable = <D, E = D>(inner: BinCode<D, E>): DynamicSize<D | null, E | null> => ({
  e: (w, v) => {
    if (v === null) return Uint8.e(w, 0)
    Uint8.e(w, 1)
    return inner.e(w, v)
  },
  d: (r) => (Uint8.d(r) === 0 ? null : inner.d(r)!),
  s: (v) => Uint8.s + (v === null ? 0 : size(inner, v)),
})

/** Creates a codec for an array of items, prefixed by the array's length. */
export const array = <D, E = D>(inner: BinCode<D, E>): DynamicSize<D[], E[]> => ({
  s: (v) => Uint32.s + v.reduce((acc, item) => acc + size(inner, item), 0),
  e: (w, v) => {
    Uint32.e(w, v.length)
    for (const item of v) inner.e(w, item)
  },
  d: (r) => {
    const results = new Array(Uint32.d(r))
    for (let i = 0; i < results.length; i++) results[i] = inner.d(r)
    return results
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
  <const T extends Record<string, FixedSize<number, any, any>>>(
    shape: T,
  ): SchemaFixed<T, StructDecode<T>, StructEncode<T>>
  <const T extends Record<string, BinCode<any>>>(
    shape: T,
  ): SchemaDynamic<T, StructDecode<T>, StructEncode<T>>
} = (shape: Record<string, BinCode<any>>): any => {
  const ks = Object.keys(shape)
  const fixed = ks.every((k) => typeof shape[k]!.s === 'number')
  const total = fixed ? ks.reduce((a, k) => a + (shape[k]!.s as number), 0) : 0
  return {
    schema: shape,
    s: fixed ? total : (v: any) => ks.reduce((a, k) => a + size(shape[k]!, v[k]), 0),
    e: (w: Writer, v: any) => {
      for (const k of ks) shape[k]!.e(w, v[k])
    },
    d: (r: Reader) => {
      const o: any = {}
      for (const k of ks) o[k] = shape[k]!.d(r)
      return o
    },
  }
}

/** Creates a codec for a partial object, where some fields may be missing. */
export const partial = <S extends Record<string, any>, D, E = D>(
  inner: SchemaFixed<S, D, E> | SchemaDynamic<S, D, E>,
): SchemaDynamic<
  { [K in keyof S]: Optional<Infer<S[K]>['encode'], Infer<S[K]>['decode']> },
  Partial<D>,
  Partial<E>
> => struct(Object.fromEntries(Object.entries(inner.schema).map(([key, value]) => [key, optional(value)]))) as any

type UnionToIntersection<U> = (U extends any ? (x: U) => void : never) extends (x: infer I) => void ? I : never

/** Creates a codec for the intersection of multiple struct schemas. */
export const intersection: {
  <T extends SchemaFixed<Record<string, FixedSize<number, any, any>>, any, any>[]>(
    schemas: T,
  ): SchemaFixed<
    Compute<UnionToIntersection<T[number]['schema']>>,
    StructDecode<Compute<UnionToIntersection<T[number]['schema']>>>,
    StructEncode<Compute<UnionToIntersection<T[number]['schema']>>>
  >
  <T extends (SchemaFixed<any, any, any> | SchemaDynamic<any, any, any>)[]>(
    schemas: T,
  ): SchemaDynamic<
    Compute<UnionToIntersection<T[number]['schema']>>,
    StructDecode<Compute<UnionToIntersection<T[number]['schema']>>>,
    StructEncode<Compute<UnionToIntersection<T[number]['schema']>>>
  >
} = (schemas: (SchemaFixed<any, any, any> | SchemaDynamic<any, any, any>)[]): any => {
  return struct(Object.fromEntries(schemas.map((s) => Object.entries(s.schema)).flat()) as any) as any
}

/** Creates a codec for a fixed-length array with elements of specific types. */
export const tuple: {
  <const T extends FixedSize<number, any, any>[]>(
    ...shape: T
  ): SchemaFixed<T, { [K in keyof T]: Infer<T[K]>['decode'] }, { [K in keyof T]: Infer<T[K]>['encode'] }>
  <const T extends BinCode<any>[]>(
    ...shape: T
  ): SchemaDynamic<T, { [K in keyof T]: Infer<T[K]>['decode'] }, { [K in keyof T]: Infer<T[K]>['encode'] }>
} = (...shape: BinCode<any>[]): any => {
  const fixed = shape.every((c) => typeof c.s === 'number')
  const total = fixed ? shape.reduce((a, c) => a + (c.s as number), 0) : 0
  return {
    schema: shape,
    s: fixed ? total : (v: any[]) => v.reduce((a, item, i) => a + size(shape[i]!, item), 0),
    e: (w: Writer, v: any[]) => {
      for (let i = 0; i < shape.length; i++) shape[i]!.e(w, v[i])
    },
    d: (r: Reader) => {
      const result: any = []
      for (let i = 0; i < shape.length; i++) result.push(shape[i]!.d(r))
      return result
    },
  }
}

/** Creates a codec for a tagged union, prefixed by a byte indicating the type. */
export function taggedUnion<const T extends Record<string, BinCode<any>>>(
  shape: T,
): SchemaDynamic<
  T,
  { [K in keyof T]: [K, Infer<T[K]>['decode']] }[keyof T],
  { [K in keyof T]: [K, Infer<T[K]>['encode']] }[keyof T]
> {
  const keys = Object.keys(shape) as (keyof T)[]
  return {
    schema: shape,
    s: (v) => Uint8.s + size(shape[v[0] as keyof T]!, v[1]),
    e: (w, [tag, value]) => {
      Uint8.e(w, keys.indexOf(tag as keyof T))
      shape[tag as keyof T]!.e(w, value)
    },
    d: (r) => {
      const tag = Uint8.d(r)
      return [keys[tag]!, shape[keys[tag]!]!.d(r)]
    },
  }
}

/** Creates a codec for a discriminated union, prefixed by a byte indicating the type. */
export const descriminatedUnion = <
  T extends string,
  S extends (
    | SchemaFixed<{ [K in T]: Literal<any> }, any, any>
    | SchemaDynamic<{ [K in T]: Literal<any> }, any, any>
  )[],
>(
  tag: T,
  schema: S,
): SchemaDynamic<S, Infer<S[number]>['decode'], Infer<S[number]>['encode']> => {
  const keys = schema.map((s) => s.schema[tag].value)
  return {
    schema,
    s: (v) => {
      const idx = keys.indexOf((v as any)[tag])
      return Uint8.s + size(schema[idx]!, v)
    },
    e: (w, v) => {
      const idx = keys.indexOf((v as any)[tag])
      Uint8.e(w, idx)
      schema[idx]!.e(w, v)
    },
    d: (r) => schema[Uint8.d(r)]!.d(r),
  }
}

/** Creates a writer for assembling binary data, either fixed-size or dynamic. */
export const writer = (size?: number): Writer & { flush: () => Uint8Array } => {
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    const dv = new DataView(buf.buffer)
    let pos = 0
    return {
      write: (n, fn) => {
        fn(dv, pos)
        pos += n
      },
      flush: () => buf,
    }
  }
  const bufs: Uint8Array[] = []
  let len = 0
  return {
    write(n, fn) {
      const chunk = new Uint8Array(n)
      fn(new DataView(chunk.buffer), 0)
      bufs.push(chunk)
      len += n
    },
    flush() {
      const out = new Uint8Array(len)
      let o = 0
      for (const b of bufs) {
        out.set(b, o)
        o += b.length
      }
      return out
    },
  }
}

/** Creates a reader for parsing binary data from a Uint8Array. */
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

/** Encodes a value into a Uint8Array using the provided codec. */
export const encode = <T>(bincode: BinCode<T>, value: T): Uint8Array => {
  const w = writer()
  bincode.e(w, value)
  return w.flush()
}

/** Decodes a value from a Uint8Array using the provided codec. */
export const decode = <T>(bincode: BinCode<T>, value: Uint8Array): T => bincode.d(reader(value)) as T

/** Reads a sequence of values from a reader using the provided codecs. */
export const read = <const A extends BinCode<any, any>[], R extends Reader>(
  reader: R,
  ...codes: A
): [R, ...{ [K in keyof A]: Infer<A[K]>['decode'] }] => {
  const result: any = []
  for (let i = 0; i < codes.length; i++) {
    result.push(codes[i]!.d(reader))
  }
  return [reader, ...result] as any
}

/** Writes a value to a writer using the provided codec. */
export const write = <E, W extends Writer>(writer: W, codec: Encoder<E>, value: E): W => {
  codec.e(writer, value)
  return writer
}
