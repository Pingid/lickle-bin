import {
  Codec,
  Decoded,
  Decoder,
  Encodable,
  Encoder,
  isSized,
  Literal,
  noop,
  Opt,
  Reader,
  SeqShape,
  Shape,
  ShapeCodec,
  ShapeSized,
  Sized,
  Writer,
} from './types.js'
import * as bin from './bin.js'

export const bool = (): Sized<boolean, boolean, 1> => bin._bool
export const uint8 = (): Sized<number, number, 1> => bin._u8c
export const int8 = (): Sized<number, number, 1> => bin._i8c
export const uint16 = (le?: boolean): Sized<number, number, 2> => (le ? bin._u16Le : bin._u16Be)
export const int16 = (le?: boolean): Sized<number, number, 2> => (le ? bin._i16Le : bin._i16Be)
export const uint32 = (le?: boolean): Sized<number, number, 4> => (le ? bin._u32Le : bin._u32Be)
export const int32 = (le?: boolean): Sized<number, number, 4> => (le ? bin._i32Le : bin._i32Be)
export const float32 = (le?: boolean): Sized<number, number, 4> => (le ? bin._f32Le : bin._f32Be)
export const bigInt64 = (le?: boolean): Sized<bigint, bigint, 8> => (le ? bin._bi64Le : bin._bi64Be)
export const bigUint64 = (le?: boolean): Sized<bigint, bigint, 8> => (le ? bin._bu64Le : bin._bu64Be)
export const float64 = (le?: boolean): Sized<number, number, 8> => (le ? bin._f64Le : bin._f64Be)
export const varint = (): Codec<number> => bin._varint

type LenOpt = { length?: Codec<number> }
export const bytes: {
  (): Codec<Uint8Array>
  <const N extends number = number>(p: { sized: N }): Sized<Uint8Array, Uint8Array, N>
  (p: LenOpt): Codec<Uint8Array>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') return bin._sizedBytes(p.sized)
  return bin._lpBytes(p?.length ?? varint()) as any
}

export const utf8: {
  (): Codec<string>
  <const T extends string = string>(): Codec<T>
  <const N extends number = number>(p: { sized: N }): Sized<string, string, N>
  <const T extends string = string, N extends number = number>(p: { sized: N }): Sized<T, T, N>
  (p: LenOpt): Codec<string>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') return bin._sizedUtf8(p.sized)
  return bin._lpUtf8(p?.length ?? varint()) as any
}

// ---------------- TITLE ----------------
export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: noop, d: () => value, value })

export const optional: {
  <D, E = D>(inner: Codec<D, E>): Opt & Codec<D | undefined, E | undefined>
} = <D, E = D>(inner: Codec<D, E>) => {
  const c: any = { optional: true }
  if (isSized(inner)) {
    const ins = (inner as Sized<any>).s
    c.e = (w: Writer, v: D | undefined) => {
      if (typeof v === 'undefined') return bin._wu8(w, 0)
      if (w.pos + 1 + ins > w.buf.length) w.grow(1 + ins)
      w.dv.setUint8(w.pos, 1)
      w.pos += 1
      inner.e(w, v as E)
    }
    c.d = (r: Reader) => {
      if (bin.ru8(r) === 0) return undefined
      r.expected(ins)
      return inner.d(r)
    }
  } else {
    c.e = (w: Writer, v: D | undefined) =>
      typeof v === 'undefined' ? bin._wu8(w, 0) : (bin._wu8(w, 1), inner.e(w, v as E))
    c.d = (r: Reader) => (bin.ru8(r) === 0 ? undefined : inner.d(r))
  }
  return c
}

export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => {
  const c: any = {}
  if (isSized(inner)) {
    const ins = (inner as Sized<any>).s
    c.e = (w: Writer, v: D | E | null) => {
      if (v === null) return bin._wu8(w, 0)
      if (w.pos + 1 + ins > w.buf.length) w.grow(1 + ins)
      w.dv.setUint8(w.pos, 1)
      w.pos += 1
      inner.e(w, v as E)
    }
    c.d = (r: Reader) => {
      if (bin.ru8(r) === 0) return null
      r.expected(ins)
      return inner.d(r)
    }
  } else {
    c.e = (w: Writer, v: D | E | null) => (v === null ? bin._wu8(w, 0) : (bin._wu8(w, 1), inner.e(w, v as E)))
    c.d = (r: Reader) => (bin.ru8(r) === 0 ? null : inner.d(r))
  }
  return c
}

// ---------------- Composite codecs ----------------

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
    // Fully sized: pre-grow / pre-check once, then call children's bare e/d.
    const e: Encoder<any>['e'] = (w, v) => {
      bin._grow(w, s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const d: Decoder<any>['d'] = (r) => {
      r.expected(s)
      const o: any = {}
      for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
      return o
    }
    return { kind: 'struct', shape, s, e, d } as StructSizedCodec<any>
  }

  // Mixed: pre-compute each child's static size (or 0 for dynamic) so we can
  // pre-grow / pre-check before each sized child without re-running `isSized`.
  const sizes: number[] = codecs.map((c) => (isSized(c) ? (c as Sized<any>).s : 0))
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0 && w.pos + cs > w.buf.length) w.grow(cs)
      codecs[i]!.e(w, v[keys[i]!])
    }
  }
  const d: Decoder<any>['d'] = (r) => {
    const o: any = {}
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0) r.expected(cs)
      o[keys[i]!] = codecs[i]!.d(r)
    }
    return o
  }
  return { kind: 'struct', shape, e, d } as StructCodec<any>
}

export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', SeqShape<S>>
export type ListCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<'list', SeqShape<S>, Decoded<S>[], Encodable<S>[]>

export const list = <S extends Codec<any>>(item: S, p?: { length?: Codec<number> }): ListCodec<S> => {
  const len = p?.length ?? varint()
  if (isSized(item)) {
    const is = (item as Sized<any>).s
    return {
      kind: 'list',
      shape: { item, len },
      e: (w, v) => {
        len.e(w, v.length)
        const total = v.length * is
        if (total > 0) bin._grow(w, total)
        for (let i = 0; i < v.length; i++) item.e(w, v[i]!)
      },
      d: (r) => {
        const ln = len.d(r)
        const total = ln * is
        if (total > 0) r.expected(total)
        const out = new Array(ln)
        for (let i = 0; i < ln; i++) out[i] = item.d(r)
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

const encodeListSized = (len: Codec<number>, item: Sized<any>) => (w: Writer, v: any[]) => {
  len.e(w, v.length)
  const total = v.length * item.s
  if (total > 0) bin._grow(w, total)
  for (let i = 0; i < v.length; i++) item.e(w, v[i]!)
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
      bin._grow(w, total)
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      r.expected(total)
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
  let s = 0
  let allSized = true
  for (const c of shape) {
    if (!isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }
  if (allSized) {
    const e: Encoder<any>['e'] = (w, v) => {
      bin._grow(w, s)
      for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
    }
    const d: Decoder<any>['d'] = (r) => {
      r.expected(s)
      const out: any = new Array(n)
      for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
      return out
    }
    return { kind: 'tuple', shape, s, e, d } as TupleSizedCodec<any>
  }
  const sizes = shape.map((c) => (isSized(c) ? (c as Sized<any>).s : 0))
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0 && w.pos + cs > w.buf.length) w.grow(cs)
      shape[i]!.e(w, v[i])
    }
  }
  const d: Decoder<any>['d'] = (r) => {
    const out: any = new Array(n)
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0) r.expected(cs)
      out[i] = shape[i]!.d(r)
    }
    return out
  }
  return { kind: 'tuple', shape, e, d } as TupleCodec<any>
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
  const tc = p?.tag ?? uint8()
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  const tcSized = isSized(tc)
  const tcS = tcSized ? (tc as Sized<any>).s : 0
  return {
    kind: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      if (tcSized && w.pos + tcS > w.buf.length) w.grow(tcS)
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => {
      if (tcSized) r.expected(tcS)
      return (shape[tc.d(r)] as any).d(r)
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

export const map = <K extends Codec<any>, V extends Codec<any>>(key: K, value: V, p?: LenOpt): MapCodec<K, V> => {
  const length = p?.length ?? varint()
  const kSize = isSized(key) ? (key as Sized<any>).s : 0
  const vSize = isSized(value) ? (value as Sized<any>).s : 0
  const pairSize = kSize + vSize
  const bothSized = kSize > 0 && vSize > 0
  return {
    kind: 'map',
    shape: { key, value },
    e: (w, v) => {
      length.e(w, v.size)
      if (bothSized) {
        const total = v.size * pairSize
        if (total > 0 && w.pos + total > w.buf.length) w.grow(total)
        for (const [k, val] of v) {
          key.e(w, k as any)
          value.e(w, val as any)
        }
      } else {
        for (const [k, val] of v) {
          if (kSize > 0 && w.pos + kSize > w.buf.length) w.grow(kSize)
          key.e(w, k as any)
          if (vSize > 0 && w.pos + vSize > w.buf.length) w.grow(vSize)
          value.e(w, val as any)
        }
      }
    },
    d: (r) => {
      const len = length.d(r)
      const out = new Map<any, any>()
      if (bothSized) {
        const total = len * pairSize
        if (total > 0) r.expected(total)
        for (let i = 0; i < len; i++) out.set(key.d(r), value.d(r))
      } else {
        for (let i = 0; i < len; i++) {
          if (kSize > 0) r.expected(kSize)
          const k = key.d(r)
          if (vSize > 0) r.expected(vSize)
          out.set(k, value.d(r))
        }
      }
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
  const itemSized = isSized(item)
  const is = itemSized ? (item as Sized<any>).s : 0
  return {
    kind: 'set',
    shape: { item, len: lc },
    e: (w, v) => {
      lc.e(w, v.size)
      if (itemSized) {
        const total = v.size * is
        if (total > 0 && w.pos + total > w.buf.length) w.grow(total)
      }
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const len = lc.d(r)
      const out = new Set<any>()
      if (itemSized) {
        const total = len * is
        if (total > 0) r.expected(total)
      }
      for (let i = 0; i < len; i++) out.add(item.d(r) as any)
      return out
    },
  }
}

export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
  let inner: Codec<D, E> | undefined
  const get = () => (inner ??= fn())
  return {
    e: (w, v) => {
      const c = get()
      if ('s' in c) {
        const s = (c as any).s as number
        if (w.pos + s > w.buf.length) w.grow(s)
      }
      c.e(w, v)
    },
    d: (r) => {
      const c = get()
      if ('s' in c) r.expected((c as any).s as number)
      return c.d(r) as D
    },
  }
}

export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any

// ---------------- Transformations ----------------

export const imap = <B extends Codec<any>, D>(
  inner: B,
  d: (v: Decoded<B>) => D,
  e: (v: D) => NoInfer<Encodable<B>>,
): Compute<Omit<B, 'd' | 'e'> & Codec<D>> => ({
  ...inner,
  e: (w, v) => inner.e(w, e(v)),
  d: (r) => d(inner.d(r)),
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
