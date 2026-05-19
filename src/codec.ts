/**
 * Notes on codec responsibility
 *
 * Sized codecs (have `s`) do NOT bounds-check themselves; the caller already knows the
 * static size and checks once. Their `e`/`d` just read/write at `pos` and advance it.
 *
 * Non-sized codecs (no `s`) MUST call `w.requires(n)` / `r.expects(n)` for every byte
 * they touch — only they know how much they'll consume.
 *
 * Composite / wrapper codecs (struct, list, tuple, sized, padded, …) own the bounds
 * check for any sized inner codec: pre-check (or sum and pre-check) its `s` before
 * dispatching to the child's bare `e`/`d`. For non-sized inner codecs, just call them.
 */

import { DecodeError } from './rw.js'
import * as L from './lib/index.js'

/** 1-byte boolean (alias for `u8`) */
export const bool: {
  (): L.Sized<boolean, boolean, 1>
  /** 1-byte boolean */
  <D extends boolean = boolean, E = D>(): L.Sized<D, E, 1>
} = () => L._bool as any

export const u8: {
  /** 1-byte unsigned integer */
  (): L.Sized<number, number, 1>
  <D extends number = number, E = D>(): L.Sized<D, E, 1>
} = () => L._u8c as any

export const i8: {
  /** 1-byte signed integer */
  (): L.Sized<number, number, 1>
  <D extends number = number, E = D>(): L.Sized<D, E, 1>
} = () => L._i8c as any

/** 2-byte unsigned integer */
export const u16: {
  (le?: boolean): L.Sized<number, number, 2>
  <D extends number = number, E = D>(le?: boolean): L.Sized<D, E, 2>
} = (le?: boolean) => (le ? L._u16Le : L._u16Be) as any

/** 2-byte signed integer */
export const i16: {
  (le?: boolean): L.Sized<number, number, 2>
  <D extends number = number, E = D>(le?: boolean): L.Sized<D, E, 2>
} = (le?: boolean) => (le ? L._i16Le : L._i16Be) as any

/** 4-byte unsigned integer */
export const u32: {
  (le?: boolean): L.Sized<number, number, 4>
  <D extends number = number, E = D>(le?: boolean): L.Sized<D, E, 4>
} = (le?: boolean) => (le ? L._u32Le : L._u32Be) as any

/** 4-byte signed integer */
export const i32: {
  (le?: boolean): L.Sized<number, number, 4>
  <D extends number = number, E = D>(le?: boolean): L.Sized<D, E, 4>
} = (le?: boolean) => (le ? L._i32Le : L._i32Be) as any

/** 4-byte float */
export const f32: {
  (le?: boolean): L.Sized<number, number, 4>
  <D extends number = number, E = D>(le?: boolean): L.Sized<D, E, 4>
} = (le?: boolean) => (le ? L._f32Le : L._f32Be) as any

/** 8-byte signed integer */
export const i64: {
  (le?: boolean): L.Sized<bigint, bigint, 8>
  <D extends bigint = bigint, E = D>(le?: boolean): L.Sized<D, E, 8>
} = (le?: boolean) => (le ? L._bi64Le : L._bi64Be) as any

/** 8-byte unsigned integer */
export const u64: {
  (le?: boolean): L.Sized<bigint, bigint, 8>
  <D extends bigint = bigint, E = D>(le?: boolean): L.Sized<D, E, 8>
} = (le?: boolean) => (le ? L._bu64Le : L._bu64Be) as any

/** 8-byte float */
export const f64: {
  (le?: boolean): L.Sized<number, number, 8>
  <D extends number = number, E = D>(le?: boolean): L.Sized<D, E, 8>
} = (le?: boolean) => (le ? L._f64Le : L._f64Be) as any

/** LEB128, 1–5 bytes */
export const varint = (): L.Codec<number> => L._varint

/** Wraps `inner` in a fixed `size`-byte slot; throws on any length mismatch — use `padded` to zero-fill short writes. */
export const sized = <D, E, const N extends number>(
  inner: L.Codec<D, E>,
  size: N,
): L.Label<'sized', L.Sized<D, E, N>> => {
  if (size < 0 || !Number.isInteger(size))
    throw new RangeError(`sized: size must be a non-negative integer (got ${size})`)

  const innerS = L._sz(inner)
  if (innerS > size) {
    throw new RangeError(`sized: inner codec size ${innerS} exceeds slot size ${size}`)
  }

  return {
    label: 'sized',
    s: size,
    e: (w, v) => {
      const start = w.pos
      inner.e(w, v)
      const written = w.pos - start
      if (written !== size) {
        throw new RangeError(`sized: encoded ${written} bytes ≠ slot size ${size} (use padded to zero-fill)`)
      }
    },
    d: L._decodeSlice(inner, size),
  }
}

export type PaddedCodec<D, E = D, N extends number = number> = L.PaddedCodec<D, E, N>

/** Zero-pads a codec to a fixed size. */
export const padded = <D, E = D, N extends number = number>(inner: L.Codec<D, E>, size: N): L.PaddedCodec<D, E, N> => {
  const innerS = L._sz(inner)
  if (innerS > size) throw new RangeError(`padded: inner size ${innerS} > ${size}`)
  return {
    label: 'padded',
    shape: { inner },
    s: size,
    e: (w, v) => {
      const start = w.pos
      inner.e(w, v)
      const written = w.pos - start
      if (written > size) throw new RangeError(`padded: encoded ${written} > ${size}`)
      if (written < size) {
        w.buf.fill(0, w.pos, start + size)
        w.pos = start + size
      }
    },
    d: (r) => {
      const start = r.pos
      const savedEnd = r.end
      r.end = start + size
      try {
        const v = inner.d(r)
        r.pos = start + size
        return v
      } finally {
        r.end = savedEnd
      }
    },
  }
}

/** Option carrying a custom length-prefix codec (defaults to `varint`). */
export type LenOpt = { length?: L.Codec<number> }
export type FramedCodec<D, E = D> = L.FramedCodec<D, E>

/** Length-prefixed codec; pass `{ length }` for a custom length codec. */
export const framed = <D, E = D>(inner: L.Codec<D, E>, p?: LenOpt): L.FramedCodec<D, E> => {
  const lc = p?.length ?? varint()
  const innerS = L._sz(inner) // 0 if inner is dynamic; pre-check is a no-op

  const decode = (r: L.Reader) => {
    const n = lc.d(r)
    r.expects(n)
    const savedEnd = r.end
    const frameEnd = r.pos + n
    r.end = frameEnd
    try {
      // Sized inner: own its bounds check against the frame window
      // (bare e/d skip the check; frame may be < inner.s).
      if (innerS) r.expects(innerS)
      const v = inner.d(r)
      r.pos = frameEnd
      return v
    } finally {
      r.end = savedEnd
    }
  }

  const c: L.FramedCodec<D, E> = {
    label: 'framed',
    shape: { inner, lc },
    e: L._lpe(inner, lc),
    d: decode,
  }

  return c
}

const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

type TypedArrayCtor =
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

const BPE = new Map<TypedArrayCtor, number>([
  [Uint8Array, 1],
  [Int8Array, 1],
  [Uint16Array, 2],
  [Int16Array, 2],
  [Uint32Array, 4],
  [Int32Array, 4],
  [Float32Array, 4],
  [Float64Array, 8],
  [BigInt64Array, 8],
  [BigUint64Array, 8],
])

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

export type TypedArrayCodec<A extends L.ArrayConstructors> = L.TypedArrayCodec<A>
/**
 * Codec for a numeric `TypedArray` (e.g. `Uint16Array`); endianness defaults to little-endian.
 *
 * Unsized on the wire — decode consumes all remaining bytes in the frame. Wrap in `framed`/`sized` to delimit.
 */
export const typed = <A extends L.ArrayConstructors>(Ctor: A, littleEndian?: boolean): L.TypedArrayCodec<A> => {
  const bpe = BPE.get(Ctor)!
  const le = littleEndian ?? true
  const needsSwap = HOST_LE !== le && bpe > 1
  return {
    label: 'typed',
    unbounded: true,
    shape: { constructor: Ctor, le },
    e: (w, v) => {
      const byteLen = v.length * bpe
      L._grow(w, byteLen)
      w.buf.set(new Uint8Array(v.buffer, v.byteOffset, byteLen), w.pos)
      if (needsSwap) swap(w.buf.subarray(w.pos, w.pos + byteLen), bpe)
      w.pos += byteLen
    },
    d: (r) => {
      const copy = r.buf.slice(r.pos, r.end)
      if (needsSwap) swap(copy, bpe)
      r.pos = r.end
      return new Ctor(copy.buffer) as InstanceType<A>
    },
  }
}

/** Raw UTF-8 string codec without a length prefix; decode consumes all remaining bytes in the frame. */
export const rawUtf8 = (): L.Unframed<string> => L._utf8

/**
 * Length-prefixed UTF-8 string codec; defaults to a `varint` length, override via `{ length }`.
 *
 * Specialized over `framed(rawUtf8())` — `_lpUtf8` fuses the worst-case grow with `encodeInto`
 * to avoid the extra capacity check and indirect call that `_utf8.e` adds.
 */
export const utf8 = (p?: LenOpt) => L._lpUtf8(p?.length ?? varint())

/** UTF-8 string codec that strips trailing NUL bytes on decode; pair with `sized`/`padded` for C-style fixed slots. */
export const cstr = (): L.Label<'cstr', L.Unframed<string>> => {
  const R = /\0+$/
  return { label: 'cstr', unbounded: true, e: L._utf8.e, d: (r) => L._utf8.d(r).replace(R, '') }
}

/** Zero-byte codec that always decodes to `value`; useful as a tag in `tagged`. */
export const literal = <const O>(value: O): L.Label<'literal', L.Literal<O>> => ({
  label: 'literal',
  s: 0,
  e: L.noop,
  d: () => value,
  value,
})

/** Wraps `inner` with a 1-byte presence prefix; missing fields are encoded as 0 and decoded as `undefined`. */
export const optional: {
  <D, E = D>(inner: L.Codec<D, E>): L.Label<'optional', L.Optional & L.Codec<D | undefined, E | undefined>>
} = <D, E = D>(inner: L.Codec<D, E>) => ({
  optional: true,
  ...L._presence('optional', undefined, inner),
})

/** Wraps `inner` with a 1-byte presence prefix; `null` is encoded as 0. */
export const nullable = <D, E = D>(inner: L.Codec<D, E>): L.Label<'nullable', L.Codec<D | null, E | null>> =>
  L._presence('nullable', null, inner)

// ---------------- Struct codecs ----------------
/** Struct codec with at least one dynamic-size field. */
export type StructCodec<S extends L.StructFields> = L.StructCodec<S>
/** Struct codec where every field is sized; itself has a static `s`. */
export type StructCodecSized<S extends L.SizedFields> = L.StructCodecSized<S>

/** Encodes fields in declaration order; result is sized when every field is sized. */
export const struct: {
  <const S extends L.SizedFields>(shape: S & { [K in keyof S]: L.Bounded<S[K]> }): StructCodecSized<S>
  <const S extends L.StructFields>(shape: S & { [K in keyof S]: L.Bounded<S[K]> }): StructCodec<S>
} = (shape: L.StructFields): any => {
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
    const e: L.StructCodecSized<any>['e'] = (w, v) => {
      L._grow(w, s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const d: L.StructCodecSized<any>['d'] = (r) => {
      const t = r.trace
      const o: any = {}
      if (!t) {
        r.expects(s)
        for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
      } else {
        for (let i = 0; i < n; i++) {
          o[keys[i]!] = DecodeError.traceChild(r, c, codecs[i]!, keys[i]!)
        }
      }
      return o
    }
    const c: L.StructCodecSized<any> = { label: 'struct', shape, s, e, d }
    return c
  }

  // Mixed: `cs &&` short-circuit avoids a function call for dynamic fields.
  const e: L.StructCodec<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) L._grow(w, cs)
      codecs[i]!.e(w, v[keys[i]!])
    }
  }

  const d: L.StructCodec<any>['d'] = (r) => {
    const t = r.trace
    const o: any = {}
    if (!t) {
      for (let i = 0; i < n; i++) {
        const cs = sizes[i]!
        if (cs) r.expects(cs)
        o[keys[i]!] = codecs[i]!.d(r)
      }
    } else {
      for (let i = 0; i < n; i++) o[keys[i]!] = DecodeError.traceChild(r, c, codecs[i]!, keys[i]!)
    }
    return o
  }
  const c: L.StructCodec<any> = { label: 'struct', shape, e, d }

  return c
}

/** Length-prefixed array codec. */
export type ListCodec<S extends L.Codec<any> = L.Codec<any>> = L.ListCodec<S>

/** Length-prefixed array of `item`; defaults to a `varint` length, override via `{ length }`. */
export const list = <S extends L.Codec<any>>(
  item: S & L.Bounded<S>,
  p?: { length?: L.Codec<number> },
): L.ListCodec<S> => {
  const len = p?.length ?? varint()
  if (!L.isSized(item as any)) {
    const e = L._encList(len, item)
    const d = L._decList(len, item, () => c)
    const c: L.ListCodec<S> = { label: 'list', shape: { item, len }, e, d }
    return c as any
  }
  const e = L._encListSized(len, item as any)
  const d = L._decListSized(len, item as any, () => c)
  const c: L.ListCodec<S> = { label: 'list', shape: { item, len }, e, d }
  return c as any
}

/** Fixed-length array codec; sized because both `size` and `item` are static. */
export type ArrayCodec<N extends number = number, S extends L.Sized<any> = L.Sized<any>> = L.ArrayCodec<N, S>

/** Fixed-length array of `size` items; no length prefix on the wire. */
export const array = <S extends L.Sized<any, any>, N extends number>(item: S, size: N): L.ArrayCodec<N, S> => {
  const total = size * item.s
  const c: L.ArrayCodec<N, S> = {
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
        r.expects(total)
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
  <const A extends L.StructShape<L.SizedFields>, const B extends L.StructShape<L.SizedFields>>(
    a: A,
    b: B,
  ): L.StructCodecSized<L.Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
  <const A extends L.StructShape<L.StructFields>, const B extends L.StructShape<L.StructFields>>(
    a: A,
    b: B,
  ): L.StructCodec<L.Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
} = (a: L.StructShape<any>, b: L.StructShape<any>): any => struct({ ...a.shape, ...b.shape })

/** Wraps every field of a struct in `optional`; all keys become optional on the decoded type. */
export const partial = <S extends L.StructFields>(
  str: L.StructShape<S>,
): L.StructCodec<{ [K in keyof S]: L.Optional & S[K] }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([k, v]) => [k, optional(v as L.Codec<any>)]))) as any

/** Positional tuple codec; produces a fixed-length array. */
export type TupleCodec<T extends L.Codec<any>[]> = L.TupleCodec<T>

/** Positional tuple of codecs; the result is sized when every element is sized. */
export const tuple: {
  <const T extends L.Sized<any, any>[]>(...shape: T & { [K in keyof T]: L.Bounded<T[K]> }): L.TupleSized<T>
  <const T extends L.Codec<any>[]>(...shape: T & { [K in keyof T]: L.Bounded<T[K]> }): L.TupleCodec<T>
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
        r.expects(s)
        for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
      } else {
        for (let i = 0; i < n; i++) out[i] = DecodeError.traceChild(r, c, shape[i]!, i)
      }
      return out
    }
    const c: L.TupleSized<any> = { label: 'tuple', shape, s, e, d }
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
        if (cs) r.expects(cs)
        out[i] = shape[i]!.d(r)
      }
    } else {
      for (let i = 0; i < n; i++) out[i] = DecodeError.traceChild(r, c, shape[i]!, i)
    }
    return out
  }
  const c: L.TupleCodec<any> = { label: 'tuple', shape, e, d }
  return c
}

export type OverlayCodec<V extends L.OverlayVariants> = L.OverlayCodec<V>

/**
 * Fixed-size discriminated union: every variant occupies the same `maxSize + 1` byte slot
 * (1-byte tag + payload zero-padded to the largest variant). Decodes to `{ [k]: value }`.
 */
export const overlay: <V extends L.OverlayVariants>(variants: V) => OverlayCodec<V> = (variants) => {
  const keys = Object.keys(variants)
  if (keys.length === 0) throw new RangeError('overlay: at least one variant required')
  if (keys.length > 256) throw new RangeError(`overlay: max 256 variants (got ${keys.length})`)

  let maxSize = 0
  for (const k of keys) {
    const c = variants[k]!
    if (!L.isSized(c)) throw new TypeError(`overlay: variant '${k}' must be sized`)
    if (c.s > maxSize) maxSize = c.s
  }
  const total = maxSize + 1
  const idx = new Map(keys.map((k, i) => [k, i]))

  const encode = (w: L.Writer, v: any) => {
    let chosen: string | undefined
    for (const k of keys) {
      if (v[k] === undefined) continue
      chosen = k
      break
    }
    if (chosen === undefined) throw new Error('overlay: no variant set')
    w.dv.setUint8(w.pos++, idx.get(chosen)!)
    const start = w.pos
    variants[chosen]!.e(w, v[chosen])
    if (w.pos < start + maxSize) {
      w.buf.fill(0, w.pos, start + maxSize)
      w.pos = start + maxSize
    }
  }

  const decode = (r: L.Reader) => {
    const i = L.ru8(r)
    if (i >= keys.length) throw new RangeError(`overlay: tag index ${i} out of bounds [0, ${keys.length})`)
    const k = keys[i]!
    const C = variants[k]!
    const start = r.pos
    const savedEnd = r.end
    r.end = start + maxSize
    try {
      const t = r.trace
      const d = t ? DecodeError.traceChild(r, c, C, k) : C.d(r)
      r.pos = start + maxSize
      return { [k]: d }
    } finally {
      r.end = savedEnd
    }
  }

  const c: L.OverlayCodec<any> = { label: 'overlay', shape: { shape: variants }, s: total, e: encode, d: decode }

  return c as any
}

/** Discriminated-union codec; decodes to the union of its variants. */
export type TaggedCodec<T extends string, S extends L.TaggedStructShape<T>[]> = L.TaggedCodec<T, S>
/** Discriminated union of structs keyed by a shared literal field; tag defaults to `uint8`. */
export const tagged = <T extends string, const S extends L.TaggedStructShape<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: L.Codec<number> },
): L.TaggedCodec<T, S> => {
  const tc = p?.tag ?? u8()
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  const tagVal = shape.map((s) => s.shape[tag].value as string | number) // path segment in trace mode
  const tcS = L._sz(tc) // 0 if tag codec is dynamic; _grow / expected become no-ops
  const c: L.TaggedCodec<T, S> = {
    label: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      L._grow(w, tcS)
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => {
      r.expects(tcS)
      const idx = tc.d(r)
      const t = r.trace
      return t ? DecodeError.traceChild(r, c, shape[idx]! as any, tagVal[idx]!) : (shape[idx] as any).d(r)
    },
  }
  return c
}

/** Greedy `Map<K, V>`; encodes pairs back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const map = <K extends L.Codec<any>, V extends L.Codec<any>>(key: K, value: V): L.MapCodec<K, V> => {
  const kSize = L._sz(key)
  const vSize = L._sz(value)
  // Bulk pre-grow is `pairSize` per pair only when *both* sides are sized.
  const bulkPair = kSize > 0 && vSize > 0 ? kSize + vSize : 0
  const c: L.MapCodec<K, V> = {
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
          if (kSize) r.expects(kSize)
          const k = key.d(r)
          if (vSize) r.expects(vSize)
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
export type SetCodec<S extends L.Codec<any> = L.Codec<any>> = L.SetCodec<S>

/** Greedy `Set<T>`; encodes items back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const set = <S extends L.Codec<any>>(item: S): L.SetCodec<S> => {
  const is = L._sz(item) // 0 if item is dynamic → bulk grow / check are no-ops
  const c: L.SetCodec<S> = {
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
          if (is) r.expects(is)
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

/** Helper for recursive schemas. */
export type Lazy<D, E = D> = L.Lazy<D, E>
/** Lazy codec. */
export type LazyCodec<C extends L.Codec<any, any> = L.Codec<any, any>> = L.LazyCodec<C>
/** Lazy codec. */
export const lazy = <C extends L.Codec<any, any>>(fn: () => C): L.LazyCodec<C> => {
  let inner: any | undefined
  const get = () => (inner ??= fn())
  const c: L.LazyCodec<C> = {
    label: 'lazy',
    shape: {
      get inner() {
        return get()
      },
    },
    e: (w: L.Writer, v: any) => {
      const c = get()
      L._grow(w, L._sz(c))
      c.e(w, v)
    },
    d: (r: L.Reader) => {
      const inner = get()
      r.expects(L._sz(inner))
      return inner.d(r)
    },
  } as any
  return c
}

/** Length-prefixed UTF-8 codec carrying `JSON.parse`/`JSON.stringify`-able values. */
export const json = <T>(): L.Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any

/** Bijective map over `inner`; preserves `s` but strips `label`/`shape`/`value` so lenses don't drill. */
export const imap = <B extends L.Codec<any>, D>(
  inner: B,
  d: (v: L.Decoded<B>) => D,
  e: (v: D) => NoInfer<L.Encodable<B>>,
): L.Compute<Omit<B, 'd' | 'e' | 'label' | 'shape' | 'value'> & L.Codec<D>> => {
  const c: any = { e: (w: L.Writer, v: D) => inner.e(w, e(v)), d: (r: L.Reader) => d(inner.d(r)) }
  if (L.isSized(inner)) c.s = (inner as L.Sized<any>).s
  return c
}

/** Returns `value` (and rewinds the reader) when `inner.d` throws. */
export const fallback = <B extends L.Codec<any>>(inner: B, value: L.Decoded<B>): B => ({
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

/** 1-byte sum type over a fixed set of `Literal`s (max 256). */
export const union = <const T extends readonly L.Literal<any>[]>(
  ...variants: T
): L.Labeled<'union'> & L.Sized<T[number]['value'], T[number]['value'], 1> => {
  if (variants.length === 0) throw new RangeError('union: at least one variant required')
  if (variants.length > 256) {
    throw new RangeError(`union: max 256 variants (got ${variants.length}); use b.tagged for larger sums`)
  }
  const idx = new Map<unknown, number>(variants.map((v, i) => [v.value, i]))
  if (idx.size !== variants.length) throw new RangeError('union: duplicate literal values')
  return {
    label: 'union',
    s: 1,
    e: (w, v) => {
      const i = idx.get(v)
      if (i === undefined) throw new RangeError(`union: ${JSON.stringify(v)} is not a member`)
      w.dv.setUint8(w.pos, i)
      w.pos += 1
    },
    d: (r) => {
      const i = L.ru8(r)
      const variant = variants[i]
      if (variant === undefined) {
        throw new RangeError(`union: tag index ${i} out of bounds [0, ${variants.length})`)
      }
      return variant.value
    },
  }
}
