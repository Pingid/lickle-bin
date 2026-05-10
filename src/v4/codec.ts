export type Writer = { dv: DataView; buf: Uint8Array; pos: number; grow(n: number): void }
export type Reader = { dv: DataView; buf: Uint8Array; pos: number; end: number }

export type Encoder<E> = { e: (w: Writer, v: E) => void }
export type Decoder<D> = { d: (r: Reader) => D }
export type Codec<D, E = D> = Decoder<D> & Encoder<E>
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

export type Size<S extends number = number> = { s: S }
export type Opt = { optional: true }

export type Sized<D, E = D, S extends number = number> = Size<S> & Codec<D, E>
export type Literal<V> = { value: V } & Sized<V, V, 0>
export type Scalar<S extends number = number, D = number, E = D> = Sized<D, E, S>

export type Shape<K extends string, S> = { kind: K; shape: S }
export type ShapeCodec<K extends string, S, D, E = D> = Shape<K, S> & Codec<D, E>
export type ShapeSized<K extends string, S, D, E = D> = Shape<K, S> & Sized<D, E>
export type SeqShape<S> = { item: S; len: Codec<number> }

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

export const isSized = <D, E = D, S extends number = number>(c: Codec<D, E>): c is Size<S> & Codec<D, E> => 's' in c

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

const _ck = (r: Reader, n: number) => {
  if (r.pos + n > r.end) throw new RangeError(`Expected ${r.pos + n} bytes, got ${r.end}`)
}

const sc = <N extends number, D = number, E = D>(
  n: N,
  enc: (dv: DataView, o: number, v: E) => void,
  dec: (dv: DataView, o: number) => D,
): Sized<D, E, N> => ({
  s: n,
  e: (w, v) => (w.grow(n), enc(w.dv, w.pos, v), (w.pos += n)),
  d: (r) => (_ck(r, n), (r.pos += n), dec(r.dv, r.pos - n)),
})

const sce = <N extends number, D = number, E = D>(
  n: N,
  enc: (dv: DataView, o: number, v: E, le?: boolean) => void,
  dec: (dv: DataView, o: number, le?: boolean) => D,
) => {
  const c = (le?: boolean): Sized<D, E, N> => ({
    s: n,
    e: (w, v) => (w.grow(n), enc(w.dv, w.pos, v, le), (w.pos += n)),
    d: (r) => (_ck(r, n), (r.pos += n), dec(r.dv, r.pos - n, le)),
  })
  const Le = c(true)
  const Be = c(false)
  return (le?: boolean): Sized<D, E, N> => (le ? Le : Be)
}

export const uint8: { (): Scalar<1>; <const O extends number = number>(): Scalar<1, O> } = (): Scalar<1> =>
  sc(
    1,
    (dv, o, v) => dv.setUint8(o, v),
    (dv, o) => dv.getUint8(o),
  )

export const int8: { (): Scalar<1>; <const O extends number = number>(): Scalar<1, O> } = (): Scalar<1> =>
  sc(
    1,
    (dv, o, v) => dv.setInt8(o, v),
    (dv, o) => dv.getInt8(o),
  )

export const uint16: { (le?: boolean): Scalar<2>; <const O extends number = number>(le?: boolean): Scalar<2, O> } = sce(
  2,
  (dv, o, v, le) => dv.setUint16(o, v, le),
  (dv, o, le) => dv.getUint16(o, le),
)
export const int16: { (le?: boolean): Scalar<2>; <const O extends number = number>(le?: boolean): Scalar<2, O> } = sce(
  2,
  (dv, o, v, le) => dv.setInt16(o, v, le),
  (dv, o, le) => dv.getInt16(o, le),
)
export const uint32: { (le?: boolean): Scalar<4>; <const O extends number = number>(le?: boolean): Scalar<4, O> } = sce(
  4,
  (dv, o, v, le) => dv.setUint32(o, v, le),
  (dv, o, le) => dv.getUint32(o, le),
)
export const int32: { (le?: boolean): Scalar<4>; <const O extends number = number>(le?: boolean): Scalar<4, O> } = sce(
  4,
  (dv, o, v, le) => dv.setInt32(o, v, le),
  (dv, o, le) => dv.getInt32(o, le),
)
export const float32: { (le?: boolean): Scalar<4>; <const O extends number = number>(le?: boolean): Scalar<4, O> } =
  sce(
    4,
    (dv, o, v, le) => dv.setFloat32(o, v, le),
    (dv, o, le) => dv.getFloat32(o, le),
  )
export const float64: { (le?: boolean): Scalar<8>; <const O extends number = number>(le?: boolean): Scalar<8, O> } =
  sce(
    8,
    (dv, o, v, le) => dv.setFloat64(o, v, le),
    (dv, o, le) => dv.getFloat64(o, le),
  )

export const bigInt64: {
  (le?: boolean): Scalar<8, bigint>
  <const O extends bigint = bigint>(le?: boolean): Scalar<8, O>
} = sce<8, bigint, bigint>(
  8,
  (dv, o, v, le) => dv.setBigInt64(o, v, le),
  (dv, o, le) => dv.getBigInt64(o, le),
)
export const bigUint64: {
  (le?: boolean): Scalar<8, bigint>
  <const O extends bigint = bigint>(le?: boolean): Scalar<8, O>
} = sce<8, bigint, bigint>(
  8,
  (dv, o, v, le) => dv.setBigUint64(o, v, le),
  (dv, o, le) => dv.getBigUint64(o, le),
)

export const bool = (): Scalar<1, boolean> => ({
  s: 1,
  e: (w, v) => _u8.e(w, v ? 1 : 0),
  d: (r) => _u8.d(r) === 1,
})

export const varint: { (): Codec<number>; <const O extends number = number>(): Codec<O> } = (): Codec<number> => ({
  e: (w, v) => {
    const s = v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5
    w.grow(s)
    let o = w.pos
    while (v >= 0x80) {
      w.dv.setUint8(o++, (v & 0x7f) | 0x80)
      v >>>= 7
    }
    w.dv.setUint8(o, v)
    w.pos += s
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
})

const _u8 = uint8()

let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())

type LenOpt = { length?: Codec<number> }

const lpBytes = (length?: LenOpt): Codec<Uint8Array> => {
  const lc = length?.length ?? varint()
  return {
    e: (w, v) => {
      lc.e(w, v.length)
      w.grow(v.length)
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

export const bytes: {
  (): Codec<Uint8Array>
  <const N extends number = number>(p: { sized: N }): Codec<Uint8Array> & Size<N>
  (p: LenOpt): Codec<Uint8Array>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const tp: Codec<Uint8Array> & Size<number> = {
      s: n,
      e: (w, v) => (w.grow(n), w.buf.set(v, w.pos), (w.pos += n)),
      d: (r) => {
        _ck(r, n)
        const v = r.buf.slice(r.pos, r.pos + n)
        r.pos += n
        return v
      },
    }
    return tp as any
  }
  return lpBytes(p as LenOpt)
}

const lpUtf8 = (length?: LenOpt): Codec<string> => {
  const lc = length?.length ?? varint()
  return {
    e: (w, v) => {
      // Worst case 3 bytes/char + max varint length, encoded straight into writer buf
      const max = v.length * 3
      // Reserve length-prefix slot (worst-case 5) + payload
      w.grow(max + 5)
      // Encode payload after a temp gap so we can write the real length once known
      const tmpStart = w.pos + 5
      const { written } = te().encodeInto(v, w.buf.subarray(tmpStart))
      // Emit varint length, then memmove payload tightly behind it
      const startPos = w.pos
      lc.e(w, written)
      const lcBytes = w.pos - startPos
      // If the length prefix is shorter than 5 bytes, slide the payload left
      if (lcBytes !== 5) w.buf.copyWithin(w.pos, tmpStart, tmpStart + written)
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

export const utf8: {
  (): Codec<string>
  <const T extends string = string>(): Codec<T>
  <const N extends number = number>(p: { sized: N }): Codec<string> & Size<N>
  <const T extends string = string, N extends number = number>(p: { sized: N }): Codec<T> & Size<N>
  (p: LenOpt): Codec<string>
  <const O extends string = string>(p: LenOpt): Codec<O>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const tp: Codec<string> & Size<number> = {
      s: n,
      e: (w, v) => (w.grow(n), w.buf.set(te().encode(v), w.pos), (w.pos += n)),
      d: (r) => {
        _ck(r, n)
        const v = td()
          .decode(r.buf.subarray(r.pos, r.pos + n))
          .replace(/\0+$/, '')
        r.pos += n
        return v
      },
    }
    return tp as any
  }
  return lpUtf8(p as LenOpt)
}

export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: () => {}, d: () => value, value })

export const optional: {
  <D, E = D>(inner: Sized<D, E>): Opt & Sized<D | undefined, E | undefined>
  <D, E = D>(inner: Codec<D, E>): Opt & Codec<D | undefined, E | undefined>
} = <D, E = D>(inner: Codec<D, E>) => {
  const c: Codec<D | undefined, E | undefined> & Opt = {
    optional: true,
    e: (w, v) => (typeof v === 'undefined' ? _u8.e(w, 0) : (_u8.e(w, 1), inner.e(w, v))),
    d: (r) => (_u8.d(r) === 0 ? undefined : inner.d(r)),
  }
  if (isSized(inner)) (c as Sized<D | undefined, E | undefined> & Opt).s = inner.s
  return c as any
}

export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => ({
  e: (w, v) => (v === null ? _u8.e(w, 0) : (_u8.e(w, 1), inner.e(w, v))),
  d: (r) => (_u8.d(r) === 0 ? null : inner.d(r)!),
})

// ---------------- Composite codecs ----------------

export type StructShape<S extends StructFields = StructFields> = Shape<'struct', S>
export type StructCodec<S extends StructFields> = ShapeCodec<'struct', S, StructDecoded<S>, StructEncodable<S>>
export type StructSizedCodec<S extends SizedFields> = ShapeSized<'struct', S, StructDecoded<S>, StructEncodable<S>>

export const struct: {
  <const S extends SizedFields>(shape: S): StructSizedCodec<S>
  <const S extends StructFields>(shape: S): StructCodec<S>
} = (shape: StructFields): any => {
  const keys = Object.keys(shape)
  const codecs = keys.map((k) => shape[k]!)
  const n = keys.length

  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
  }

  // Pre-defined field order locks hidden class for V8.
  // We rebuild a fresh object each call via in-order property assignment.
  const d: Decoder<any>['d'] = (r) => {
    const o: any = {}
    for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
    return o
  }

  let s = 0
  let allSized = true
  for (let i = 0; i < n; i++) {
    const c = codecs[i]!
    if (!isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }
  if (allSized) {
    // Pre-grow once; inner sized codecs will still re-check grow but the branch is cheap.
    const eS: Encoder<any>['e'] = (w, v) => {
      w.grow(s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const sc: StructSizedCodec<any> = { kind: 'struct', shape, s, e: eS, d }
    return sc
  }
  const dc: StructCodec<any> = { kind: 'struct', shape, e, d }
  return dc
}

export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', SeqShape<S>>
export type ListCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<'list', SeqShape<S>, Decoded<S>[], Encodable<S>[]>

export const list = <S extends Codec<any>>(item: S, p?: { length?: Codec<number> }): ListCodec<S> => {
  const len = p?.length ?? varint()
  // Pre-grow when items are sized: one grow for the whole list payload.
  if (isSized(item)) {
    const is = (item as any).s as number
    return {
      kind: 'list',
      shape: { item, len },
      e: (w, v) => {
        len.e(w, v.length)
        w.grow(v.length * is)
        for (let i = 0; i < v.length; i++) item.e(w, v[i]!)
      },
      d: (r) => {
        const out = new Array(len.d(r))
        for (let i = 0; i < out.length; i++) out[i] = item.d(r)
        return out
      },
    }
  }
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

export const array = <L extends number, S extends Sized<any, any>>(size: L, item: S): ArrayCodec<L, S> => {
  const total = size * item.s
  return {
    kind: 'array',
    shape: { item, size },
    s: total,
    e: (w, v) => {
      w.grow(total)
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      const out = new Array(size)
      for (let i = 0; i < size; i++) out[i] = item.d(r)
      return out as any
    },
  }
}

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

export const tuple: {
  <const T extends Sized<any, any>[]>(...shape: T): TupleSizedCodec<T>
  <const T extends Codec<any>[]>(...shape: T): TupleCodec<T>
} = (...shape: Codec<any>[]): any => {
  const n = shape.length
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
  }
  const d: Decoder<any>['d'] = (r) => {
    const out: any = new Array(n)
    for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
    return out
  }
  let s = 0
  for (const c of shape) {
    if (!isSized(c)) return { kind: 'tuple', shape, e, d } as TupleCodec<any>
    s += c.s
  }
  const eS: Encoder<any>['e'] = (w, v) => {
    w.grow(s)
    for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
  }
  return { kind: 'tuple', shape: shape as Sized<any>[], s, e: eS, d } as TupleSizedCodec<any>
}

type DiscriminatedStruct<T extends string> = StructShape<{ [K in T]: Literal<any> }>
export type TaggedCodec<T extends string, S extends DiscriminatedStruct<T>[]> = ShapeCodec<
  'tagged',
  { tag: Codec<number>; shape: S },
  { [K in keyof S]: Decoded<S[K]> }[number],
  { [K in keyof S]: Encodable<S[K]> }[number]
>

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
  }
}

export type MapShape<K extends Codec<any>, V extends Codec<any>> = Shape<'map', { key: K; value: V }>
export type MapCodec<K extends Codec<any>, V extends Codec<any>> = ShapeCodec<
  'map',
  { key: K; value: V },
  Map<Decoded<K>, Decoded<V>>,
  Map<Encodable<K>, Encodable<V>>
>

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
  }
}

export type SetShape<S extends Codec<any> = Codec<any>> = Shape<'set', SeqShape<S>>
export type SetCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<
  'set',
  SeqShape<S>,
  Set<Decoded<S>>,
  Set<Encodable<S>>
>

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
  }
}

export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
  let inner: Codec<D, E> | undefined
  const get = () => (inner ??= fn())
  return {
    e: (w, v) => get().e(w, v),
    d: (r) => get().d(r) as D,
  }
}

export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any
