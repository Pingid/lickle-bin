import * as L from '../lib/index.js'
import { DecodeError } from '../rw.js'

/**
 * Discriminated union codec; tightly packed (no padding) so each encoding takes only as many
 * bytes as the chosen variant needs. Use `union.fixed` for a constant-size slot (every variant
 * zero-padded to the largest one) — required when you want lens random-access into variants.
 *
 * Two forms:
 * - **Keyed** — `union({ a, b, c })`: variant is selected by which key is set on the input
 *   object. Wire format is `tag-index || payload`. Decodes to `{ [k]: value }`.
 * - **Tagged** — `union('kind', [structs])`: every variant must be a struct with a
 *   `literal`/`constant` field at `key`. Decodes to the variant's full struct type.
 *   Literal tags (zero-byte) emit a separate index; constant tags are read in place from the
 *   variant struct itself.
 */
export const union: {
  /** Keyed dynamic-size union; variant chosen by which key is present, encoded as `tag || payload`. */
  <V extends L.RecordCodec>(variants: V, opts?: { tag?: L.Codec<number> }): UnionKeyedCodec<V>
  /** Tagged dynamic-size union over struct variants discriminated by a `literal`/`constant` at `key`. */
  <const K extends string, const V extends L.ConstantTagged<K>[]>(
    key: K,
    variants: V,
    opts?: { tag?: L.Codec<number> },
  ): UnionTaggedCodec<K, V>
  /**
   * Fixed-size variant of `union`: every encoding occupies the same `tag + maxVariant.s` bytes,
   * with shorter variants zero-padded to the slot size. All variants must be sized.
   */
  fixed: {
    /** Keyed fixed-size union; produces a `Sized` codec with `s = tag.s + max(variant.s)`. */
    <V extends L.RecordSized>(variants: V, opts?: { tag?: L.Sized<number> }): UnionKeyedSizedCodec<V>
    /** Tagged fixed-size union; produces a `Sized` codec, padding short variants to the largest. */
    <const K extends string, const V extends (L.ConstantTagged<K> & L.Size)[]>(
      key: K,
      variants: V,
      opts?: { tag?: L.Sized<number> },
    ): UnionTaggedSizedCodec<K, V>
  }
} = ((...args: any[]) =>
  typeof args[0] === 'string'
    ? _taggedUnion(args[0], args[1], args[2], false)
    : _keyedUnion(args[0], args[1], false)) as any
;(union as any).fixed = (...args: any[]) =>
  typeof args[0] === 'string' ? _taggedUnion(args[0], args[1], args[2], true) : _keyedUnion(args[0], args[1], true)

/** Shape descriptor for a keyed-union codec; carries the variants record and tag codec. */
export type UnionKeyedShape<V extends L.RecordCodec = L.RecordCodec> = L.Shape<
  'union-keyed',
  { variants: V; tag: L.Codec<number> }
>
/** Discriminated-union codec; decodes to the union of its variants. */
export type UnionKeyedSizedCodec<V extends L.RecordSized = L.RecordSized> = UnionKeyedShape<V> &
  L.Sized<UnionKeyedTagDecoded<V>, UnionKeyedTagEncodable<V>, number>

/** Discriminated-union codec; decodes to the union of its variants. */
export type UnionKeyedCodec<V extends L.RecordCodec = L.RecordCodec> = UnionKeyedShape<V> &
  L.Codec<UnionKeyedTagDecoded<V>, UnionKeyedTagEncodable<V>>

export const _keyedUnion = (variants: L.RecordCodec, opts: any, padded: boolean): any => {
  const keys = Object.keys(variants)
  if (keys.length === 0) throw new RangeError('union: at least one variant required')

  const tag: L.Codec<number> = opts?.tag ?? L._u8c
  const tagS = L._sz(tag)
  if (keys.length - 1 > L._lenMax(tag)) {
    throw new RangeError(`union: ${keys.length} variants exceeds tag codec range`)
  }

  let maxSize = 0
  if (padded) {
    for (const k of keys) {
      const v: any = variants[k]
      if (!L.isSized(v)) throw new TypeError(`union.padded: variant '${k}' must be sized`)
      if (v.s > maxSize) maxSize = v.s
    }
  }
  const total = padded ? tagS + maxSize : 0
  const idxOf = new Map(keys.map((k, i) => [k, i]))

  const encode = (w: L.Writer, v: any) => {
    let chosen: string | undefined
    for (const k of keys) {
      if (v[k] !== undefined) {
        chosen = k
        break
      }
    }
    if (chosen === undefined) throw new Error('union: no variant set')

    if (padded) L._grow(w, total)
    else if (tagS) L._grow(w, tagS)
    tag.e(w, idxOf.get(chosen)!)

    const payloadStart = w.pos
    ;(variants as any)[chosen].e(w, v[chosen])

    if (padded) {
      const slotEnd = payloadStart + maxSize
      if (w.pos < slotEnd) {
        w.buf.fill(0, w.pos, slotEnd)
        w.pos = slotEnd
      }
    }
  }

  const decode = (r: L.Reader) => {
    if (tagS) r.ensure(tagS)
    const i = tag.d(r)
    if (i < 0 || i >= keys.length) {
      throw new RangeError(`union: tag index ${i} out of bounds [0, ${keys.length})`)
    }
    const k = keys[i]!
    const C = (variants as any)[k]

    if (padded) {
      const slotStart = r.pos
      const savedEnd = r.end
      r.end = slotStart + maxSize
      try {
        const t = r.trace
        const val = t ? DecodeError.traceChild(r, c, C, k) : C.d(r)
        r.pos = slotStart + maxSize
        return { [k]: val }
      } finally {
        r.end = savedEnd
      }
    }
    const t = r.trace
    return { [k]: t ? DecodeError.traceChild(r, c, C, k) : C.d(r) }
  }

  const c: any = { label: 'union-keyed', shape: { variants, tag }, e: encode, d: decode }
  if (padded) c.s = total
  return c
}

/** Shape descriptor for a tagged-union codec; carries the variant list and discriminator codec. */
export type UnionTaggedShape<
  K extends string = string,
  V extends L.ConstantTagged<K>[] = L.ConstantTagged<K>[],
> = L.Shape<'union-tagged', { variants: V; tag: TagValue<K, V[number]> }>

/** Fixed-size tagged union codec; sized to `tag.s + max(variant.s)`. */
export type UnionTaggedSizedCodec<
  K extends string = string,
  V extends L.ConstantTagged<K>[] = L.ConstantTagged<K>[],
> = UnionTaggedShape<K, V> & L.Sized<TaggedDecoded<V>, TaggedEncodable<V>, number>

/** Tagged-union codec; decodes to the union of its variant struct types. */
export type UnionTaggedCodec<
  K extends string = string,
  V extends L.ConstantTagged<K>[] = L.ConstantTagged<K>[],
> = UnionTaggedShape<K, V> & L.Codec<TaggedDecoded<V>, TaggedEncodable<V>>

export const _taggedUnion = (key: string, variants: any[], opts: any, padded: boolean): any => {
  if (variants.length === 0) throw new RangeError('union: at least one variant required')

  // Inspect each variant's tag field.
  const tagFields: any[] = new Array(variants.length)
  for (let i = 0; i < variants.length; i++) {
    const variant = variants[i]
    if (!L.isShape(variant) || variant.label !== 'struct') {
      throw new TypeError(`union: variant ${i} must be a struct`)
    }
    const tf = variant.shape[key]
    if (!tf || !('value' in tf)) {
      throw new TypeError(`union: variant ${i} must have a literal/constant at '${key}'`)
    }
    tagFields[i] = tf
  }

  // All tag fields must share the same wire size (consistent format on the wire).
  const tagS = tagFields[0].s
  for (let i = 1; i < tagFields.length; i++) {
    if (tagFields[i].s !== tagS) {
      throw new TypeError(`union: tag field size inconsistent (variant 0: ${tagS}, variant ${i}: ${tagFields[i].s})`)
    }
  }

  const tagValues = tagFields.map((t) => t.value)
  const valueToIdx = new Map<any, number>()
  for (let i = 0; i < tagValues.length; i++) {
    if (valueToIdx.has(tagValues[i])) {
      throw new RangeError(`union: duplicate tag value at variants ${valueToIdx.get(tagValues[i])} and ${i}`)
    }
    valueToIdx.set(tagValues[i], i)
  }

  // Discriminator strategy:
  //   tagS == 0 (literal): variant emits 0 bytes for tag → we write a separate index
  //   tagS  > 0 (constant): variant emits the tag itself → we peek + rewind on decode
  const writesIndex = tagS === 0
  let discriminator: L.Codec<any>
  if (writesIndex) {
    discriminator = opts?.tag ?? L._u8c
    if (variants.length - 1 > L._lenMax(discriminator)) {
      throw new RangeError(`union: ${variants.length} variants exceeds tag codec range`)
    }
  } else {
    const inner = tagFields[0].shape?.inner
    if (!inner) {
      throw new TypeError(`union: variant 0 tag field must be a 'constant' exposing shape.inner`)
    }
    discriminator = inner
  }
  const discS = L._sz(discriminator)

  let maxSize = 0
  if (padded) {
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i]
      if (!L.isSized(v)) throw new TypeError(`union.padded: variant ${i} must be sized`)
      if (v.s > maxSize) maxSize = v.s
    }
  }
  // Padded total = (separate discriminator bytes, if any) + max variant slot.
  // For constant-tagged variants, the tag is *inside* the variant's struct.s already.
  const total = padded ? (writesIndex ? discS : 0) + maxSize : 0

  const encode = (w: L.Writer, v: any) => {
    const tagValue = v[key]
    const idx = valueToIdx.get(tagValue)
    if (idx === undefined) {
      throw new RangeError(`union: unknown tag value ${JSON.stringify(tagValue)}`)
    }

    if (padded) L._grow(w, total)

    if (writesIndex) {
      if (!padded && discS) L._grow(w, discS)
      discriminator.e(w, idx)
    }

    const payloadStart = w.pos
    variants[idx].e(w, v)

    if (padded) {
      const slotEnd = payloadStart + maxSize
      if (w.pos < slotEnd) {
        w.buf.fill(0, w.pos, slotEnd)
        w.pos = slotEnd
      }
    }
  }

  const decode = (r: L.Reader) => {
    let idx: number

    if (writesIndex) {
      if (discS) r.ensure(discS)
      idx = discriminator.d(r)
      if (idx < 0 || idx >= variants.length) {
        throw new RangeError(`union: tag index ${idx} out of bounds [0, ${variants.length})`)
      }
    } else {
      // Read tag via the constant's inner codec, look up the variant, rewind so
      // the variant's own constant re-reads and verifies. One redundant read +
      // eq() check per decode; saves us from threading a "skip first field"
      // path through struct.
      const peekStart = r.pos
      if (discS) r.ensure(discS)
      const tagValue = discriminator.d(r)
      const found = valueToIdx.get(tagValue)
      if (found === undefined) {
        throw new RangeError(`union: unknown tag value ${JSON.stringify(tagValue)}`)
      }
      idx = found
      r.pos = peekStart
    }

    const variant = variants[idx]
    const seg = tagValues[idx]

    if (padded) {
      const slotStart = r.pos
      const savedEnd = r.end
      r.end = slotStart + maxSize
      try {
        const t = r.trace
        const value = t ? DecodeError.traceChild(r, c, variant, seg) : variant.d(r)
        r.pos = slotStart + maxSize
        return value
      } finally {
        r.end = savedEnd
      }
    }
    const t = r.trace
    return t ? DecodeError.traceChild(r, c, variant, seg) : variant.d(r)
  }

  const c: any = {
    label: 'union-tagged',
    shape: { variants, tag: discriminator, key, writesIndex, tagValues },
    e: encode,
    d: decode,
  }
  if (padded) c.s = total
  return c
}

// ---------------- Helper types ----------------
type TagValue<K, V> = K extends keyof V ? (V[K] extends L.Constant<infer T> ? T : never) : never
type StructWithTag<T extends string = string, V extends L.Constant<any> = L.Constant<any>> = L.Shape<
  string,
  { [K in T]: V }
>

type TaggedDecoded<S extends StructWithTag[]> = { [K in keyof S]: L.Decoded<S[K]> }[number]
type TaggedEncodable<S extends StructWithTag[]> = { [K in keyof S]: L.Encodable<S[K]> }[number]

type UnionKeyedTagDecoded<V> = { [K in keyof V]: { [P in K]: L.Decoded<V[K]> } }[keyof V]
type UnionKeyedTagEncodable<V> = { [K in keyof V]: { [P in K]: L.Encodable<V[K]> } }[keyof V]
