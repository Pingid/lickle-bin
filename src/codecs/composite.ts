import * as L from '../lib/index.js'
import { optional } from './wrap.js'

// ---------------- Struct codecs ----------------
export declare namespace struct {
  export type Shape<S extends L.RecordCodec = L.RecordCodec> = L.codec.Shape<'struct', S>
  export type Codec<S extends L.RecordCodec = L.RecordCodec> = struct.Shape<S> &
    L.codec.Type<L.DecodedRecord<S>, L.EncodableRecord<S>>
  export type Sized<S extends L.RecordSized = L.RecordSized> = struct.Shape<S> &
    L.codec.Sized<L.DecodedRecord<S>, L.EncodableRecord<S>>
}

/** Encodes fields in declaration order; result is sized when every field is sized. */
export const struct: {
  <const S extends L.RecordSized>(shape: S): struct.Sized<S>
  <const S extends L.RecordCodec>(shape: S & L.BoundedRecord<S>): struct.Codec<S>
} = (shape: L.RecordCodec): any => {
  const keys = Object.keys(shape)
  const codecs = keys.map((k) => shape[k]!)
  const n = keys.length

  let s = 0
  let allSized = true
  for (let i = 0; i < n; i++) {
    const c = codecs[i]!
    if (!L.is.sized(c)) {
      allSized = false
      break
    }
    s += c.s
  }

  const sizes: number[] = codecs.map(L._sz) // static size of each field (0 if dynamic)

  if (allSized) {
    // Fully sized: pre-grow / pre-check once, then call children's bare e/d.
    const e: struct.Sized<any>['e'] = (w, v) => {
      w.ensure(s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const d: struct.Sized<any>['d'] = (r) => {
      r.ensure(s)
      const o: any = {}
      for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
      return o
    }
    return { label: 'struct', shape, s, e, d }
  }

  // Mixed: `cs &&` short-circuit avoids a function call for dynamic fields.
  const e: struct.Codec<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) w.ensure(cs)
      codecs[i]!.e(w, v[keys[i]!])
    }
  }

  const d: struct.Codec<any>['d'] = (r) => {
    const o: any = {}
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) r.ensure(cs)
      o[keys[i]!] = codecs[i]!.d(r)
    }
    return o
  }

  return { label: 'struct', shape, e, d }
}

export declare namespace list {
  /** Shape descriptor for a list codec; carries the item codec and length-prefix codec. */
  export type Shape<S extends L.codec.Type<any> = L.codec.Type<any>> = L.codec.Shape<
    'list',
    { item: S; len: L.codec.Type<number> }
  >
  /** Length-prefixed array codec. */
  export type Codec<S extends L.codec.Type<any> = L.codec.Type<any>> = list.Shape<S> &
    L.codec.Type<L.codec.Decoded<S>[], L.codec.Encodable<S>[]>
}
/** Length-prefixed array of `item`; defaults to a `varint` length, override via `{ length }`. */
export const list = <S extends L.codec.Type<any>>(
  item: S & L.codec.Bounded<S>,
  p?: { length?: L.codec.Type<number> },
): list.Codec<S> => {
  const len = p?.length ?? L._varint
  const sized = L.is.sized(item as any)
  const e = sized ? L._encListSized(len, item as any) : L._encList(len, item)
  const d = sized ? L._decListSized(len, item as any) : L._decList(len, item)
  return { label: 'list', shape: { item, len }, e, d } as any
}

export declare namespace array {
  /** Shape descriptor for a fixed-length array codec. */
  export type Shape<N extends number = number, S extends L.codec.Sized<any> = L.codec.Sized<any>> = L.codec.Shape<
    'array',
    { item: S; size: N }
  >
  /** Fixed-length array codec; sized because both `size` and `item` are static. */
  export type Codec<N extends number = number, S extends L.codec.Sized<any> = L.codec.Sized<any>> = array.Shape<N, S> &
    L.codec.Sized<L.codec.Decoded<S>[] & { length: N }, L.codec.Encodable<S>[] & { length: N }>
}
/** Fixed-length array of `size` items; no length prefix on the wire. */
export const array = <S extends L.codec.Sized<any, any>, N extends number>(item: S, size: N): array.Codec<N, S> => {
  const total = size * item.s
  return {
    label: 'array',
    shape: { item, size },
    s: total,
    e: (w, v) => {
      w.ensure(total)
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      r.ensure(total)
      const out = new Array(size)
      for (let i = 0; i < size; i++) out[i] = item.d(r)
      return out as any
    },
  }
}

/** Merge two struct shapes; `b`'s fields win on overlap (both at the type level and on the wire). */
export const intersect: {
  <const A extends struct.Shape<L.RecordSized>, const B extends struct.Shape<L.RecordSized>>(
    a: A,
    b: B,
  ): struct.Sized<MergeShape<A['shape'], B['shape']>>
  <const A extends struct.Shape, const B extends struct.Shape>(
    a: A,
    b: B,
  ): struct.Codec<MergeShape<A['shape'], B['shape']>>
} = (a: struct.Shape<any>, b: struct.Shape<any>): any => struct({ ...a.shape, ...b.shape })

type MergeShape<A, B> = { [K in keyof A | keyof B]: K extends keyof B ? B[K] : K extends keyof A ? A[K] : never }

/** Wraps every field of a struct in `optional`; all keys become optional on the decoded type. */
export const partial = <S extends L.RecordCodec>(
  str: struct.Shape<S>,
): struct.Codec<{ [K in keyof S]: L.codec.Optional & S[K] }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([k, v]) => [k, optional(v as L.codec.Type<any>)]))) as any

export declare namespace tuple {
  export type Shape<T extends L.codec.Type<any>[] = L.codec.Type<any>[]> = L.codec.Shape<'tuple', T>
  export type Codec<T extends L.codec.Type<any>[] = L.codec.Type<any>[]> = tuple.Shape<T> &
    L.codec.Type<{ [K in keyof T]: L.codec.Decoded<T[K]> }, { [K in keyof T]: L.codec.Encodable<T[K]> }>
  export type Sized<T extends L.codec.Sized<any>[] = L.codec.Sized<any>[]> = tuple.Shape<T> &
    L.codec.Sized<{ [K in keyof T]: L.codec.Decoded<T[K]> }, { [K in keyof T]: L.codec.Encodable<T[K]> }>
}
/** Positional tuple of codecs; the result is sized when every element is sized. */
export const tuple: {
  <const T extends L.codec.Sized<any, any>[]>(...shape: T): tuple.Sized<T>
  <const T extends L.codec.Type<any>[]>(...shape: T & { [K in keyof T]: L.codec.Bounded<T[K]> }): tuple.Codec<T>
} = (...shape: L.codec.Type<any>[]): any => {
  const n = shape.length
  let s = 0
  let allSized = true
  for (const c of shape) {
    if (!L.is.sized(c)) {
      allSized = false
      break
    }
    s += c.s
  }
  const sizes = shape.map(L._sz)
  if (allSized) {
    const e: L.codec.Encoder<any>['e'] = (w, v) => {
      w.ensure(s)
      for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
    }
    const d: L.codec.Decoder<any>['d'] = (r) => {
      r.ensure(s)
      const out: any = new Array(n)
      for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
      return out
    }
    return { label: 'tuple', shape, s, e, d }
  }
  const e: L.codec.Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) w.ensure(cs)
      shape[i]!.e(w, v[i])
    }
  }

  const d: L.codec.Decoder<any>['d'] = (r) => {
    const out: any = new Array(n)
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) r.ensure(cs)
      out[i] = shape[i]!.d(r)
    }
    return out
  }
  return { label: 'tuple', shape, e, d }
}

export declare namespace map {
  export type Shape<
    K extends L.codec.Type<any> = L.codec.Type<any>,
    V extends L.codec.Type<any> = L.codec.Type<any>,
  > = L.codec.Shape<'map', { key: K; value: V }>
  /** Greedy `Map` codec; decodes pairs until the surrounding frame ends. */
  export type Codec<
    K extends L.codec.Type<any> = L.codec.Type<any>,
    V extends L.codec.Type<any> = L.codec.Type<any>,
  > = map.Shape<K, V> &
    L.codec.Unframed<Map<L.codec.Decoded<K>, L.codec.Decoded<V>>, Map<L.codec.Encodable<K>, L.codec.Encodable<V>>>
}

/** Greedy `Map<K, V>`; encodes pairs back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const map = <K extends L.codec.Type<any>, V extends L.codec.Type<any>>(key: K, value: V): map.Codec<K, V> => {
  const kSize = L._sz(key)
  const vSize = L._sz(value)
  // Bulk pre-grow is `pairSize` per pair only when *both* sides are sized.
  const bulkPair = kSize > 0 && vSize > 0 ? kSize + vSize : 0
  return {
    label: 'map',
    shape: { key, value },
    unbounded: true,
    e: (w, v) => {
      if (bulkPair) w.ensure(v.size * bulkPair)
      for (const [k, val] of v) {
        if (kSize) w.ensure(kSize)
        key.e(w, k as any)
        if (vSize) w.ensure(vSize)
        value.e(w, val as any)
      }
    },
    d: (r) => {
      const out = new Map<any, any>()
      while (r.pos < r.end) {
        if (kSize) r.ensure(kSize)
        const k = key.d(r)
        if (vSize) r.ensure(vSize)
        out.set(k, value.d(r))
      }
      return out
    },
  }
}

export declare namespace set {
  export type Shape<S extends L.codec.Type<any> = L.codec.Type<any>> = L.codec.Shape<'set', { item: S }>
  export type Codec<S extends L.codec.Type<any> = L.codec.Type<any>> = set.Shape<S> &
    L.codec.Unframed<Set<L.codec.Decoded<S>>, Set<L.codec.Encodable<S>>>
}

/** Greedy `Set<T>`; encodes items back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const set = <S extends L.codec.Type<any>>(item: S): set.Codec<S> => {
  const is = L._sz(item) // 0 if item is dynamic → bulk grow / check are no-ops
  return {
    label: 'set',
    shape: { item },
    unbounded: true,
    e: (w, v) => {
      if (is) w.ensure(v.size * is)
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const out = new Set<any>()
      while (r.pos < r.end) {
        if (is) r.ensure(is)
        out.add(item.d(r))
      }
      return out
    },
  }
}
