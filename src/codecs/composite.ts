import { DecodeError } from '../rw.js'
import * as L from '../lib/index.js'
import { optional } from './wrap.js'

// ---------------- Struct codecs ----------------
/** Struct codec with at least one dynamic-size field. */
export type StructShape<S extends L.RecordCodec = L.RecordCodec> = L.Shape<'struct', S>

/** Struct codec with at least one dynamic-size field. */
export type StructCodec<S extends L.RecordCodec = L.RecordCodec> = StructShape<S> &
  L.Codec<L.DecodedRecord<S>, L.EncodableRecord<S>>

/** Struct codec where every field is sized; itself has a static `s`. */
export type StructCodecSized<S extends L.RecordSized = L.RecordSized> = StructShape<S> &
  L.Sized<L.DecodedRecord<S>, L.EncodableRecord<S>>

/** Encodes fields in declaration order; result is sized when every field is sized. */
export const struct: {
  <const S extends L.RecordSized>(shape: S & { [K in keyof S]: L.Bounded<S[K]> }): StructCodecSized<S>
  <const S extends L.RecordCodec>(shape: S & { [K in keyof S]: L.Bounded<S[K]> }): StructCodec<S>
} = (shape: L.RecordCodec): any => {
  const keys = Object.keys(shape)
  const codecs = keys.map((k) => shape[k]!)
  const n = keys.length

  let s = 0
  let allSized = true
  for (let i = 0; i < n; i++) {
    const c = codecs[i]!
    if (!L.isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }

  const sizes: number[] = codecs.map(L._sz) // static size of each field (0 if dynamic)

  if (allSized) {
    // Fully sized: pre-grow / pre-check once, then call children's bare e/d.
    const e: StructCodecSized<any>['e'] = (w, v) => {
      L._grow(w, s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const d: StructCodecSized<any>['d'] = (r) => {
      const t = r.trace
      const o: any = {}
      if (!t) {
        r.ensure(s)
        for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
      } else {
        for (let i = 0; i < n; i++) {
          o[keys[i]!] = DecodeError.traceChild(r, c, codecs[i]!, keys[i]!)
        }
      }
      return o
    }
    const c: StructCodecSized<any> = { label: 'struct', shape, s, e, d }
    return c
  }

  // Mixed: `cs &&` short-circuit avoids a function call for dynamic fields.
  const e: StructCodec<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) L._grow(w, cs)
      codecs[i]!.e(w, v[keys[i]!])
    }
  }

  const d: StructCodec<any>['d'] = (r) => {
    const t = r.trace
    const o: any = {}
    if (!t) {
      for (let i = 0; i < n; i++) {
        const cs = sizes[i]!
        if (cs) r.ensure(cs)
        o[keys[i]!] = codecs[i]!.d(r)
      }
    } else {
      for (let i = 0; i < n; i++) o[keys[i]!] = DecodeError.traceChild(r, c, codecs[i]!, keys[i]!)
    }
    return o
  }
  const c: StructCodec<any> = { label: 'struct', shape, e, d }

  return c
}

/** Shape descriptor for a list codec; carries the item codec and length-prefix codec. */
export type ListShape<S extends L.Codec<any> = L.Codec<any>> = L.Shape<'list', { item: S; len: L.Codec<number> }>
/** Length-prefixed array codec. */
export type ListCodec<S extends L.Codec<any> = L.Codec<any>> = ListShape<S> & L.Codec<L.Decoded<S>[], L.Encodable<S>[]>

/** Length-prefixed array of `item`; defaults to a `varint` length, override via `{ length }`. */
export const list = <S extends L.Codec<any>>(
  item: S & L.Bounded<S>,
  p?: { length?: L.Codec<number> },
): ListCodec<S> => {
  const len = p?.length ?? L._varint
  if (!L.isSized(item as any)) {
    const e = L._encList(len, item)
    const d = L._decList(len, item, () => c)
    const c: ListCodec<S> = { label: 'list', shape: { item, len }, e, d }
    return c as any
  }
  const e = L._encListSized(len, item as any)
  const d = L._decListSized(len, item as any, () => c)
  const c: ListCodec<S> = { label: 'list', shape: { item, len }, e, d }
  return c as any
}

/** Shape descriptor for a fixed-length array codec. */
export type ArrayShape<N extends number = number, S extends L.Sized<any> = L.Sized<any>> = L.Shape<
  'array',
  { item: S; size: N }
>

/** Fixed-length array codec; sized because both `size` and `item` are static. */
export type ArrayCodec<N extends number = number, S extends L.Sized<any> = L.Sized<any>> = ArrayShape<N, S> &
  L.Sized<L.Decoded<S>[] & { length: N }, L.Encodable<S>[] & { length: N }>

/** Fixed-length array of `size` items; no length prefix on the wire. */
export const array = <S extends L.Sized<any, any>, N extends number>(item: S, size: N): ArrayCodec<N, S> => {
  const total = size * item.s
  const c: ArrayCodec<N, S> = {
    label: 'array',
    shape: { item, size },
    s: total,
    e: (w, v) => {
      L._grow(w, total)
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      const t = r.trace
      const out = new Array(size)
      if (!t) {
        r.ensure(total)
        for (let i = 0; i < size; i++) out[i] = item.d(r)
      } else {
        for (let i = 0; i < size; i++) out[i] = DecodeError.traceChild(r, c, item, i)
      }
      return out as any
    },
  }
  return c
}

/** Merge two struct shapes; `b`'s fields win on overlap (both at the type level and on the wire). */
export const intersect: {
  <const A extends StructShape<L.RecordSized>, const B extends StructShape<L.RecordSized>>(
    a: A,
    b: B,
  ): StructCodecSized<L.Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
  <const A extends StructShape, const B extends StructShape>(
    a: A,
    b: B,
  ): StructCodec<L.Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
} = (a: StructShape<any>, b: StructShape<any>): any => struct({ ...a.shape, ...b.shape })

/** Wraps every field of a struct in `optional`; all keys become optional on the decoded type. */
export const partial = <S extends L.RecordCodec>(
  str: StructShape<S>,
): StructCodec<{ [K in keyof S]: L.Optional & S[K] }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([k, v]) => [k, optional(v as L.Codec<any>)]))) as any

export type TupleShape<T extends L.Codec<any>[] = L.Codec<any>[]> = L.Shape<'tuple', T>

/** Positional tuple codec; produces a fixed-length array. */
export type TupleCodec<T extends L.Codec<any>[] = L.Codec<any>[]> = TupleShape<T> &
  L.Codec<{ [K in keyof T]: L.Decoded<T[K]> }, { [K in keyof T]: L.Encodable<T[K]> }>

/** Tuple codec where every element is sized. */
export type TupleSized<T extends L.Sized<any>[] = L.Sized<any>[]> = TupleShape<T> &
  L.Sized<{ [K in keyof T]: L.Decoded<T[K]> }, { [K in keyof T]: L.Encodable<T[K]> }>

/** Positional tuple of codecs; the result is sized when every element is sized. */
export const tuple: {
  <const T extends L.Sized<any, any>[]>(...shape: T & { [K in keyof T]: L.Bounded<T[K]> }): TupleSized<T>
  <const T extends L.Codec<any>[]>(...shape: T & { [K in keyof T]: L.Bounded<T[K]> }): TupleCodec<T>
} = (...shape: L.Codec<any>[]): any => {
  const n = shape.length
  let s = 0
  let allSized = true
  for (const c of shape) {
    if (!L.isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }
  const sizes = shape.map(L._sz)
  if (allSized) {
    const e: L.Encoder<any>['e'] = (w, v) => {
      L._grow(w, s)
      for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
    }
    const d: L.Decoder<any>['d'] = (r) => {
      const t = r.trace
      const out: any = new Array(n)
      if (!t) {
        r.ensure(s)
        for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
      } else {
        for (let i = 0; i < n; i++) out[i] = DecodeError.traceChild(r, c, shape[i]!, i)
      }
      return out
    }
    const c: TupleSized<any> = { label: 'tuple', shape, s, e, d }
    return c
  }
  const e: L.Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) L._grow(w, cs)
      shape[i]!.e(w, v[i])
    }
  }

  const d: L.Decoder<any>['d'] = (r) => {
    const t = r.trace
    const out: any = new Array(n)
    if (!t) {
      for (let i = 0; i < n; i++) {
        const cs = sizes[i]!
        if (cs) r.ensure(cs)
        out[i] = shape[i]!.d(r)
      }
    } else {
      for (let i = 0; i < n; i++) out[i] = DecodeError.traceChild(r, c, shape[i]!, i)
    }
    return out
  }
  const c: TupleCodec<any> = { label: 'tuple', shape, e, d }
  return c
}

/** Shape descriptor for a `Map` codec; carries the key and value codecs. */
export type MapShape<K extends L.Codec<any> = L.Codec<any>, V extends L.Codec<any> = L.Codec<any>> = L.Shape<
  'map',
  { key: K; value: V }
>

/** Greedy `Map` codec; decodes pairs until the surrounding frame ends. */
export type MapCodec<K extends L.Codec<any> = L.Codec<any>, V extends L.Codec<any> = L.Codec<any>> = MapShape<K, V> &
  L.Unframed<Map<L.Decoded<K>, L.Decoded<V>>, Map<L.Encodable<K>, L.Encodable<V>>>
/** Greedy `Map<K, V>`; encodes pairs back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const map = <K extends L.Codec<any>, V extends L.Codec<any>>(key: K, value: V): MapCodec<K, V> => {
  const kSize = L._sz(key)
  const vSize = L._sz(value)
  // Bulk pre-grow is `pairSize` per pair only when *both* sides are sized.
  const bulkPair = kSize > 0 && vSize > 0 ? kSize + vSize : 0
  const c: MapCodec<K, V> = {
    label: 'map',
    shape: { key, value },
    unbounded: true,
    e: (w, v) => {
      if (bulkPair) L._grow(w, v.size * bulkPair)
      for (const [k, val] of v) {
        if (kSize) L._grow(w, kSize)
        key.e(w, k as any)
        if (vSize) L._grow(w, vSize)
        value.e(w, val as any)
      }
    },
    d: (r) => {
      const t = r.trace
      const out = new Map<any, any>()
      if (!t) {
        while (r.pos < r.end) {
          if (kSize) r.ensure(kSize)
          const k = key.d(r)
          if (vSize) r.ensure(vSize)
          out.set(k, value.d(r))
        }
      } else {
        let i = 0
        while (r.pos < r.end) {
          const k = DecodeError.traceChild(r, c, key, i)
          out.set(k, DecodeError.traceChild(r, c, value, i))
          i++
        }
      }
      return out
    },
  }
  return c
}

/** Greedy `Set` codec; decodes items until the surrounding frame ends. */
export type SetShape<S extends L.Codec<any> = L.Codec<any>> = L.Shape<'set', { item: S }>
/** Greedy `Set` codec; decodes items until the surrounding frame ends. */
export type SetCodec<S extends L.Codec<any> = L.Codec<any>> = SetShape<S> &
  L.Unframed<Set<L.Decoded<S>>, Set<L.Encodable<S>>>

/** Greedy `Set<T>`; encodes items back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const set = <S extends L.Codec<any>>(item: S): SetCodec<S> => {
  const is = L._sz(item) // 0 if item is dynamic → bulk grow / check are no-ops
  const c: SetCodec<S> = {
    label: 'set',
    shape: { item },
    unbounded: true,
    e: (w, v) => {
      if (is) L._grow(w, v.size * is)
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const t = r.trace
      const out = new Set<any>()
      if (!t) {
        while (r.pos < r.end) {
          if (is) r.ensure(is)
          out.add(item.d(r))
        }
      } else {
        let i = 0
        while (r.pos < r.end) out.add(DecodeError.traceChild(r, c, item, i++))
      }
      return out
    },
  }
  return c
}
