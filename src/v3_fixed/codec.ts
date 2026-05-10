export type Writer = { dv: DataView; buf: Uint8Array; pos: number }
export type Reader = { dv: DataView; buf: Uint8Array; pos: number; end: number }

/** Measures the size of a value encoded by a codec. */
export type Measure<E> = { m(v: E): number }
/** Encodes a value, returning the number of bytes written. */
export type Encoder<E> = { e: (w: Writer, value: E) => void }
/** Decodes a value. */
export type Decoder<D> = { d: (r: Reader) => D }

/** Combined encoder/decoder. */
export type Codec<D, E = D> = Decoder<D> & Encoder<E> & Measure<E>
/** Extracts codec's decoded type. */
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
/** Extracts codec's encodable type. */
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

// ---------------- Marker Types ----------------
/** Codec with fixed byte size. */
export type Size<S extends number = number> = { s: S }
/** Codec for optional used for type inference on structs */
export type Opt = { optional: true }

// ---------------- Codec Variants ----------------
/** Codec with fixed byte size. */
export type Sized<D, E = D, S extends number = number> = Size<S> & Codec<D, E>
/** Codec for a literal value that is not stored in the buffer. */
export type Literal<V> = { value: V } & Sized<V, V, 0>
/** Codec for a scalar value. */
export type Scalar<S extends number = number, D = number, E = D> = Sized<D, E, S>

// ---------------- Composite codec types ----------------
export type Shape<K extends string, S> = { kind: K; shape: S }
/** Shape for a codec. */
export type ShapeCodec<K extends string, S, D, E = D> = Shape<K, S> & Codec<D, E>
/** Shape for a sized codec. */
export type ShapeSized<K extends string, S, D, E = D> = Shape<K, S> & Sized<D, E>
/** Shape for a sequence codec. */
export type SeqShape<S> = { item: S; len: Codec<number> }

// ---------------- Struct helper types ----------------
type Compute<T> = { [K in keyof T]: T[K] } & {}

type StructFields = Record<string, Codec<any>>
type SizedFields = Record<string, Sized<any>>

type StructDecoded<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Opt ? never : K]: Decoded<S[K]>
  }
>
type StructEncodable<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Opt ? never : K]: Encodable<S[K]>
  }
>

/** Checks if a codec is a fixed-size codec. */
export const isSized = <D, E = D, S extends number = number>(c: Codec<D, E>): c is Size<S> & Codec<D, E> => 's' in c

/** Wraps an inner codec with a pair of mapping functions */
export const imap = <B extends Codec<any>, D>(
  inner: B,
  d: (v: Decoded<B>) => D,
  e: (v: D) => NoInfer<Encodable<B>>,
): Compute<Omit<B, 'd' | 'e' | 'm'> & Codec<D>> => ({
  ...inner,
  e: (w, v) => inner.e(w, e(v)),
  d: (r) => d(inner.d(r)),
  m: (v) => inner.m(e(v)),
})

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

// ---------------- Scalar helpers ----------------
const _ck = (r: Reader, n: number) => {
  if (r.pos + n > r.end) throw new RangeError(`Expected ${r.pos + n} bytes, got ${r.end}`)
}

/** @internal Builds a fixed-size scalar codec (no endian flag). */
const sc = <N extends number, D = number, E = D>(
  n: N,
  enc: (dv: DataView, o: number, v: E) => void,
  dec: (dv: DataView, o: number) => D,
): Sized<D, E, N> => ({
  s: n,
  e: (w, v) => (enc(w.dv, w.pos, v), (w.pos += n)),
  d: (r) => (_ck(r, n), (r.pos += n), dec(r.dv, r.pos - n)),
  m: () => n,
})

/** @internal Builds a fixed-size scalar codec factory with optional little-endian flag. */
const sce = <N extends number, D = number, E = D>(
  n: N,
  enc: (dv: DataView, o: number, v: E, le?: boolean) => void,
  dec: (dv: DataView, o: number, le?: boolean) => D,
) => {
  const c = (le?: boolean): Sized<D, E, N> => ({
    s: n,
    e: (w, v) => (enc(w.dv, w.pos, v, le), (w.pos += n)),
    d: (r) => (_ck(r, n), (r.pos += n), dec(r.dv, r.pos - n, le)),
    m: () => n,
  })
  const Le = c(true)
  const Be = c(false)
  return (le?: boolean): Sized<D, E, N> => (le ? Le : Be)
}

/** Creates a codec for an 8-bit unsigned integer. */
export const uint8: {
  (): Scalar<1>
  <const O extends number = number>(): Scalar<1, O>
} = (): Scalar<1> =>
  sc(
    1,
    (dv, o, v) => dv.setUint8(o, v),
    (dv, o) => dv.getUint8(o),
  )

/** Creates a codec for an 8-bit signed integer. */
export const int8: {
  (): Scalar<1>
  <const O extends number = number>(): Scalar<1, O>
} = (): Scalar<1> =>
  sc(
    1,
    (dv, o, v) => dv.setInt8(o, v),
    (dv, o) => dv.getInt8(o),
  )

/** Creates a codec for a 16-bit unsigned integer. */
export const uint16: {
  (le?: boolean): Scalar<2>
  <const O extends number = number>(le?: boolean): Scalar<2, O>
} = sce(
  2,
  (dv, o, v, le) => dv.setUint16(o, v, le),
  (dv, o, le) => dv.getUint16(o, le),
)

/** Creates a codec for a 16-bit signed integer. */
export const int16: {
  (le?: boolean): Scalar<2>
  <const O extends number = number>(le?: boolean): Scalar<2, O>
} = sce(
  2,
  (dv, o, v, le) => dv.setInt16(o, v, le),
  (dv, o, le) => dv.getInt16(o, le),
)

/** Creates a codec for a 32-bit unsigned integer. */
export const uint32: {
  (le?: boolean): Scalar<4>
  <const O extends number = number>(le?: boolean): Scalar<4, O>
} = sce(
  4,
  (dv, o, v, le) => dv.setUint32(o, v, le),
  (dv, o, le) => dv.getUint32(o, le),
)

/** Creates a codec for a 32-bit signed integer. */
export const int32: {
  (le?: boolean): Scalar<4>
  <const O extends number = number>(le?: boolean): Scalar<4, O>
} = sce(
  4,
  (dv, o, v, le) => dv.setInt32(o, v, le),
  (dv, o, le) => dv.getInt32(o, le),
)

/** Creates a codec for a 32-bit float. */
export const float32: {
  (le?: boolean): Scalar<4>
  <const O extends number = number>(le?: boolean): Scalar<4, O>
} = sce(
  4,
  (dv, o, v, le) => dv.setFloat32(o, v, le),
  (dv, o, le) => dv.getFloat32(o, le),
)

/** Creates a codec for a 64-bit float. */
export const float64: {
  (le?: boolean): Scalar<8>
  <const O extends number = number>(le?: boolean): Scalar<8, O>
} = sce(
  8,
  (dv, o, v, le) => dv.setFloat64(o, v, le),
  (dv, o, le) => dv.getFloat64(o, le),
)

/** Creates a codec for a 64-bit signed BigInt. */
export const bigInt64: {
  (le?: boolean): Scalar<8, bigint>
  <const O extends bigint = bigint>(le?: boolean): Scalar<8, O>
} = sce<8, bigint, bigint>(
  8,
  (dv, o, v, le) => dv.setBigInt64(o, v, le),
  (dv, o, le) => dv.getBigInt64(o, le),
)

/** Creates a codec for a 64-bit unsigned BigInt. */
export const bigUint64: {
  (le?: boolean): Scalar<8, bigint>
  <const O extends bigint = bigint>(le?: boolean): Scalar<8, O>
} = sce<8, bigint, bigint>(
  8,
  (dv, o, v, le) => dv.setBigUint64(o, v, le),
  (dv, o, le) => dv.getBigUint64(o, le),
)

/** Creates a codec for a boolean value. */
export const bool = (): Scalar<1, boolean> => ({
  s: 1,
  e: (w, v) => _u8.e(w, v ? 1 : 0),
  d: (r) => _u8.d(r) === 1,
  m: () => 1,
})

/** Creates a codec for a variable-length unsigned 32-bit integer (LEB128, 1-5 bytes). */
export const varint: {
  (): Codec<number>
  <const O extends number = number>(): Codec<O>
} = (): Codec<number> => ({
  e: (w, v) => {
    let o = w.pos
    while (v >= 0x80) {
      w.dv.setUint8(o++, (v & 0x7f) | 0x80)
      v >>>= 7
    }
    w.dv.setUint8(o, v)
    w.pos = o + 1
  },
  d: (r) => {
    let v = 0
    let s = 0
    let b: number
    do {
      b = _u8.d(r)
      v |= (b & 0x7f) << s
      s += 7
    } while (b & 0x80)
    return v >>> 0
  },
  m: (v) => (v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5),
})

const _u8 = uint8()

/** Shared encoder/decoder */
let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())
type LenOpt = { length?: Codec<number> }

/** Builds a length-prefixed byte array codec using the provided length codec. */
const lpBytes = (length?: LenOpt): Codec<Uint8Array> => {
  const lc = length?.length ?? varint()
  return {
    m: (v) => lc.m(v.length) + v.length,
    e: (w, v) => {
      lc.e(w, v.length)
      w.buf.set(v, w.pos)
      w.pos += v.length
    },
    d: (r) => {
      const n = lc.d(r)
      _ck(r, n)
      const v = r.buf.subarray(r.pos, r.pos + n)
      r.pos += n
      return v
    },
  }
}

/** Creates a codec for a dynamic or fixed-size byte array. */
export const bytes: {
  (): Codec<Uint8Array>
  (p: LenOpt): Codec<Uint8Array>
} = (p?: LenOpt) => lpBytes(p)

// Shared scratch buffer for measure-time UTF-8 byte counting.
let _scratch: Uint8Array | undefined
const _scratchOf = (n: number) => {
  if (!_scratch || _scratch.length < n) _scratch = new Uint8Array(n)
  return _scratch
}

const lpUtf8 = (length?: LenOpt): Codec<string> => {
  const lc = length?.length ?? varint()
  return {
    // For measure: we have to compute exact UTF-8 byte length. encodeInto into
    // shared scratch is the cheapest portable way; bytes are recomputed at encode time.
    m: (v) => {
      const { written } = te().encodeInto(v, _scratchOf(v.length * 3))
      return lc.m(written) + written
    },
    e: (w, v) => {
      const { written } = te().encodeInto(v, _scratchOf(v.length * 3))
      lc.e(w, written)
      w.buf.set(_scratch!.subarray(0, written), w.pos)
      w.pos += written
    },
    d: (r) => {
      const n = lc.d(r)
      _ck(r, n)
      const v = td().decode(r.buf.subarray(r.pos, r.pos + n))
      r.pos += n
      return v
    },
  }
}

/** Creates a codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const utf8: {
  (): Codec<string>
  (p: LenOpt): Codec<string>
  <const O extends string = string>(p: LenOpt): Codec<O>
} = lpUtf8

/** Creates a zero-sized codec for a literal value that is not stored in the buffer. */
export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: () => 0, d: () => value, value, m: () => 0 })

/** Wraps a codec to make its value optional, prefixed by a byte indicating presence. Note null is not undefined should use nullable instead. */
export const optional: {
  <D, E = D>(inner: Sized<D, E>): Opt & Sized<D | undefined, E | undefined>
  <D, E = D>(inner: Codec<D, E>): Opt & Codec<D | undefined, E | undefined>
} = <D, E = D>(inner: Codec<D, E>) => {
  const e: Encoder<any>['e'] = (w, v) => (typeof v === 'undefined' ? _u8.e(w, 0) : (_u8.e(w, 1), inner.e(w, v)))
  const d: Decoder<any>['d'] = (r) => (_u8.d(r) === 0 ? undefined : inner.d(r))
  const c: Codec<D | undefined, E | undefined> & Opt = {
    optional: true,
    e,
    d,
    m: (v) => (typeof v === 'undefined' ? 1 : 1 + inner.m(v)),
  }
  if (isSized(inner)) {
    ;(c as Sized<D | undefined, E | undefined> & Opt).s = inner.s
    return c
  }
  return c as any
}

/** Wraps a codec to make its value nullable, prefixed by a byte indicating presence. */
export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => ({
  e: (w, v) => (v === null ? _u8.e(w, 0) : (_u8.e(w, 1), inner.e(w, v))),
  d: (r) => (_u8.d(r) === 0 ? null : inner.d(r)!),
  m: (v) => (v === null ? 1 : 1 + inner.m(v)),
})

// ---------------- Composite codecs ----------------

export type StructShape<S extends StructFields = StructFields> = Shape<'struct', S>
export type StructCodec<S extends StructFields> = ShapeCodec<'struct', S, StructDecoded<S>, StructEncodable<S>>
export type StructSizedCodec<S extends SizedFields> = ShapeSized<'struct', S, StructDecoded<S>, StructEncodable<S>>

/** Creates a codec for an object from a shape of codecs. */
export const struct: {
  <const S extends SizedFields>(shape: S): StructSizedCodec<S>
  <const S extends StructFields>(shape: S): StructCodec<S>
} = (shape: StructFields): any => {
  const keys = Object.keys(shape)
  const codecs = keys.map((k) => shape[k]!)
  let dynSized = 0
  const dyn = keys
    .map((_, i) => (isSized(codecs[i]!) ? ((dynSized += codecs[i]!.s), undefined) : i))
    .filter((i) => i !== undefined)

  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < keys.length; i++) codecs[i]!.e(w, v[keys[i]!]!)
  }
  const t: any = {}
  for (let i = 0; i < keys.length; i++) t[keys[i]!] = undefined

  const d: Decoder<any>['d'] = (r) => {
    const o: any = { ...t }
    for (let i = 0; i < keys.length; i++) o[keys[i]!] = codecs[i]!.d(r)
    return o
  }

  const m: Measure<any>['m'] = (v) => {
    let n = dynSized
    for (let i = 0; i < dyn.length; i++) n += codecs[dyn[i]!]!.m(v[keys[dyn[i]!]!]!)
    return n
  }

  if (dyn.length === 0) {
    const sc: StructSizedCodec<any> = { kind: 'struct', s: dynSized, shape, e, d, m: () => dynSized }
    return sc
  }
  return { kind: 'struct', shape, e, d, m }
}

export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', SeqShape<S>>
export type ListCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<'list', SeqShape<S>, Decoded<S>[], Encodable<S>[]>

/** Creates a dynamic-length codec for a list of items, prefixed by the list's length. */
export const list = <S extends Codec<any>>(item: S, p?: { length?: Codec<number> }): ListCodec<S> => {
  const len = p?.length ?? varint()
  return {
    kind: 'list',
    shape: { item, len },
    e: (w, v) => {
      len.e(w, v.length)
      for (let i = 0; i < v.length; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      const out = new Array(len.d(r))
      for (let i = 0; i < out.length; i++) out[i] = item.d(r)
      return out
    },
    m: (v) => {
      let n = len.m(v.length)
      for (let i = 0; i < v.length; i++) n += item.m(v[i]!)
      return n
    },
  }
}

export type ArrayShape<L extends number = number, S extends Sized<any> = Sized<any>> = Shape<
  'array',
  { item: S; size: L }
>
export type ArrayCodec<L extends number = number, S extends Sized<any> = Sized<any>> = ShapeSized<
  'array',
  { item: S; size: L },
  Decoded<S>[] & { length: L },
  Encodable<S>[] & { length: L }
>

/** Creates a fixed-size codec for a fixed-length array of fixed-size items, with no length prefix. */
export const array = <L extends number, S extends Sized<any, any>>(size: L, item: S): ArrayCodec<L, S> => {
  const s = size * item.s
  return {
    kind: 'array',
    shape: { item, size },
    s,
    e: (w, v) => {
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      const out = new Array(size)
      for (let i = 0; i < size; i++) out[i] = item.d(r)
      return out as any
    },
    m: () => s,
  }
}

/** Creates a codec for the intersection of multiple struct schemas. */
export const intersect: {
  <const A extends StructShape<SizedFields>, const B extends StructShape<SizedFields>>(
    a: A,
    b: B,
  ): StructSizedCodec<Compute<A['shape'] & B['shape']>>
  <const A extends StructShape<StructFields>, const B extends StructShape<StructFields>>(
    a: A,
    b: B,
  ): StructCodec<Compute<A['shape'] & B['shape']>>
} = (a: StructShape<any>, b: StructShape<any>): any => struct({ ...a.shape, ...b.shape })

/** Creates a codec for a partial object, where some fields may be missing. */
export const partial = <S extends StructFields>(str: StructShape<S>): StructCodec<{ [K in keyof S]: Opt & S[K] }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([k, v]) => [k, optional(v)]))) as any

export type TupleShape<T extends Codec<any>[] = Codec<any>[]> = Shape<'tuple', T>
export type TupleCodec<T extends Codec<any>[]> = ShapeCodec<
  'tuple',
  T,
  { [K in keyof T]: Decoded<T[K]> },
  { [K in keyof T]: Encodable<T[K]> }
>
export type TupleSizedCodec<T extends Sized<any>[]> = ShapeSized<
  'tuple',
  T,
  { [K in keyof T]: Decoded<T[K]> },
  { [K in keyof T]: Encodable<T[K]> }
>

/** Creates a codec for a fixed-length array with elements of specific types. */
export const tuple: {
  <const T extends Sized<any, any>[]>(...shape: T): TupleSizedCodec<T>
  <const T extends Codec<any>[]>(...shape: T): TupleCodec<T>
} = (...shape: Codec<any>[]): any => {
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < shape.length; i++) shape[i]!.e(w, v[i]!)
  }
  const d: Decoder<any>['d'] = (r) => {
    const out: any = new Array(shape.length)
    for (let i = 0; i < shape.length; i++) out[i] = shape[i]!.d(r)
    return out
  }
  const m: Measure<any>['m'] = (v) => {
    let n = 0
    for (let i = 0; i < shape.length; i++) n += shape[i]!.m(v[i]!)
    return n
  }
  let s = 0
  for (const c of shape) {
    if (!isSized(c)) {
      const tc: TupleCodec<any> = { kind: 'tuple', shape, e, d, m }
      return tc
    }
    s += c.s
  }
  const bc: TupleSizedCodec<any> = { kind: 'tuple', shape: shape as Sized<any>[], s, e, d, m: () => s }
  return bc as any
}

type DiscriminatedStruct<T extends string> = StructShape<{ [K in T]: Literal<any> }>
export type TaggedCodec<T extends string, S extends DiscriminatedStruct<T>[]> = ShapeCodec<
  'tagged',
  { tag: Codec<number>; shape: S },
  { [K in keyof S]: Decoded<S[K]> }[number],
  { [K in keyof S]: Encodable<S[K]> }[number]
>

/** Creates a codec for a tagged union, prefixed by an integer indicating the variant. */
export const tagged = <T extends string, const S extends DiscriminatedStruct<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: Codec<number> },
): TaggedCodec<T, S> => {
  const tc = p?.tag ?? _u8
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  return {
    kind: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => (shape[tc.d(r)] as any).d(r),
    m: (v) => {
      const idx = idxm[(v as any)[tag]]
      return tc.m(idx) + (shape[idx] as any).m(v)
    },
  }
}

export type MapShape<K extends Codec<any>, V extends Codec<any>> = Shape<'map', { key: K; value: V }>
export type MapCodec<K extends Codec<any>, V extends Codec<any>> = ShapeCodec<
  'map',
  { key: K; value: V },
  Map<Decoded<K>, Decoded<V>>,
  Map<Encodable<K>, Encodable<V>>
>

/** Creates a codec for a `Map`, prefixed by the map's size, with separate codecs for keys and values. */
export const map = <K extends Codec<any>, V extends Codec<any>>(key: K, value: V, p?: LenOpt): MapCodec<K, V> => {
  const length = p?.length ?? varint()
  return {
    kind: 'map',
    shape: { key, value },
    e: (w, v) => {
      length.e(w, v.size)
      for (const [k, val] of v) {
        key.e(w, k as any)
        value.e(w, val as any)
      }
    },
    d: (r) => {
      const len = length.d(r)
      const out = new Map<any, any>()
      for (let i = 0; i < len; i++) out.set(key.d(r), value.d(r))
      return out
    },
    m: (v) => {
      let n = length.m(v.size)
      for (const [k, val] of v) n += key.m(k as any) + value.m(val as any)
      return n
    },
  }
}

export type SetShape<S extends Codec<any> = Codec<any>> = Shape<'set', SeqShape<S>>
export type SetCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<
  'set',
  SeqShape<S>,
  Set<Decoded<S>>,
  Set<Encodable<S>>
>
/** Creates a codec for a `Set`, prefixed by the set's size. */
export const set = <S extends Codec<any>>(item: S, p?: LenOpt): SetCodec<S> => {
  const lc = p?.length ?? varint()
  return {
    kind: 'set',
    shape: { item, len: lc },
    e: (w, v) => {
      lc.e(w, v.size)
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const len = lc.d(r)
      const out = new Set<any>()
      for (let i = 0; i < len; i++) out.add(item.d(r) as any)
      return out
    },
    m: (v) => {
      let n = lc.m(v.size)
      for (const it of v) n += item.m(it as any)
      return n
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
    m: (v) => get().m(v),
  }
}

/** Creates a codec for a dynamic-sized JSON encoded string. */
export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any
