import { DecodeError } from '../rw.js'
import * as L from '../lib/index.js'
import type { StructShape } from './composite.js'

/** Zero-byte codec that always decodes to `value`; useful as a tag in `tagged`. */
export const literal = <const O>(value: O): L.Label<'literal', L.Literal<O>> => ({
  label: 'literal',
  s: 0,
  e: L.noop,
  d: () => value,
  value,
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

export type OverlayVariants = Record<string, L.Sized<any>>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type OverlayShape<S extends OverlayVariants = OverlayVariants> = L.Shape<'overlay', { shape: S }>
/** Discriminated-union codec; decodes to the union of its variants. */
export type OverlayCodec<V extends OverlayVariants = OverlayVariants> = L.Compute<
  OverlayShape<V> &
    L.Sized<
      { [K in keyof V]: L.Compute<{ [P in K]: L.Decoded<V[K]> }> }[keyof V],
      { [K in keyof V]: L.Compute<{ [P in K]: L.Encodable<V[K]> }> }[keyof V],
      number
    >
>

/**
 * Fixed-size discriminated union: every variant occupies the same `maxSize + 1` byte slot
 * (1-byte tag + payload zero-padded to the largest variant). Decodes to `{ [k]: value }`.
 */
export const overlay: <V extends OverlayVariants>(variants: V) => OverlayCodec<V> = (variants) => {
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

  const c: OverlayCodec<any> = { label: 'overlay', shape: { shape: variants }, s: total, e: encode, d: decode }

  return c as any
}

// export type OverlayVariants = Record<string, L.Sized<any>>
// /** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
// export type OverlayShape<S extends OverlayVariants = OverlayVariants> = L.Shape<'overlay', { shape: S }>
// /** Discriminated-union codec; decodes to the union of its variants. */
// export type OverlayCodec<V extends OverlayVariants = OverlayVariants> = L.Compute<
//   OverlayShape<V> &
//     L.Sized<
//       { [K in keyof V]: L.Compute<{ [P in K]: L.Decoded<V[K]> }> }[keyof V],
//       { [K in keyof V]: L.Compute<{ [P in K]: L.Encodable<V[K]> }> }[keyof V],
//       number
//     >
// >

// /**
//  * Fixed-size discriminated union: every variant occupies the same `maxSize + 1` byte slot
//  * (1-byte tag + payload zero-padded to the largest variant). Decodes to `{ [k]: value }`.
//  */
// overlay.tagged = <const K extends string, const V extends StructShape<{ [_K in K]: L.Literal<any> }>[]>(
//   tag: K,
//   variants: V,
// ) =>
//   (any = (variants) => {
//     return {} as any
//   })

export type TaggedStructShape<T extends string> = StructShape<{ [K in T]: L.Literal<any> }>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type TaggedShape<T extends string = string, S extends TaggedStructShape<T>[] = TaggedStructShape<T>[]> = L.Shape<
  'tagged',
  { tag: L.Codec<number>; shape: S }
>
/** Discriminated-union codec; decodes to the union of its variants. */
export type TaggedCodec<
  T extends string = string,
  S extends TaggedStructShape<T>[] = TaggedStructShape<T>[],
> = TaggedShape<T, S> &
  L.Codec<{ [K in keyof S]: L.Decoded<S[K]> }[number], { [K in keyof S]: L.Encodable<S[K]> }[number]>
/** Discriminated union of structs keyed by a shared literal field; tag defaults to `uint8`. */
export const tagged = <T extends string, const S extends TaggedStructShape<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: L.Codec<number> },
): TaggedCodec<T, S> => {
  const tc = p?.tag ?? L._u8c
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  const tagVal = shape.map((s) => s.shape[tag].value as string | number) // path segment in trace mode
  const tcS = L._sz(tc) // 0 if tag codec is dynamic; _grow / expected become no-ops
  const c: TaggedCodec<T, S> = {
    label: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      L._grow(w, tcS)
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => {
      r.ensure(tcS)
      const idx = tc.d(r)
      const t = r.trace
      return t ? DecodeError.traceChild(r, c, shape[idx]! as any, tagVal[idx]!) : (shape[idx] as any).d(r)
    },
  }
  return c
}
