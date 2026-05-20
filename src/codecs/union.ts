import * as L from '../lib/index.js'
import { struct } from './composite.js'

/**
 * Keyed discriminated union; the variant is chosen by which key on the input object is set
 * (`undefined` keys are ignored). Wire format: `tag-index || payload`. Decodes to `{ [k]: value }`.
 *
 * `keyed.fixed` zero-pads every encoding to `tag.s + max(variant.s)` — required for lens random-access.
 */
export const keyed: {
  /** Dynamic-size keyed union; payload is variable-length. */
  <V extends L.RecordCodec>(variants: V, opts?: { tag?: L.Codec.Type<number> }): keyed.Codec<V>
  /** Fixed-size keyed union; payload zero-padded to `max(variant.s)`. All variants must be sized. */
  fixed: <V extends L.RecordSized>(variants: V, opts?: { tag?: L.Codec.Sized<number> }) => keyed.Sized<V>
} = ((variants: L.RecordCodec, opts: any) => _keyed(variants, opts, false)) as any
;(keyed as any).fixed = (variants: L.RecordSized, opts: any) => _keyed(variants, opts, true)

export declare namespace keyed {
  export type Shape<V extends L.RecordCodec = L.RecordCodec> = L.Codec.Shape<
    'keyed',
    { variants: V; tag: L.Codec.Type<number> }
  >
  export type Sized<V extends L.RecordSized = L.RecordSized> = Shape<V> &
    L.Codec.Sized<KeyedDecoded<V>, KeyedEncodable<V>, number>
  export type Codec<V extends L.RecordCodec = L.RecordCodec> = Shape<V> &
    L.Codec.Type<KeyedDecoded<V>, KeyedEncodable<V>>
}

/**
 * Tagged discriminated union over struct variants; each variant must carry a `literal`/`constant`
 * field at `key`. Decodes to the variant's full struct type. Literal tags (zero-byte) emit a separate
 * index; constant tags are read in place from the variant struct itself.
 *
 * `tagged.fixed` zero-pads to the largest variant.
 */
export const tagged: {
  /** Dynamic-size tagged union; payload is variable-length. */
  <const K extends string, const V extends ConstantTagged<K>[]>(
    key: K,
    variants: V & L.BoundedRecord<V>,
    opts?: { tag?: L.Codec.Type<number> },
  ): tagged.Codec<K, V>
  /** Fixed-size tagged union; payload zero-padded to `max(variant.s)`. */
  fixed: <const K extends string, const V extends (ConstantTagged<K> & L.Codec.Size)[]>(
    key: K,
    variants: V,
    opts?: { tag?: L.Codec.Sized<number> },
  ) => tagged.Sized<K, V>
} = ((key: string, variants: any[], opts: any) => _tagged(key, variants, opts, false)) as any
;(tagged as any).fixed = (key: string, variants: any[], opts: any) => _tagged(key, variants, opts, true)

export declare namespace tagged {
  /** Shape descriptor for a tagged-union codec; carries the variant list and the value→idx tag codec. */
  export type Shape<K extends string = string, V extends ConstantTagged<K>[] = ConstantTagged<K>[]> = L.Codec.Shape<
    'tagged',
    { variants: V; tag: L.Codec.Type<any> }
  >

  /** Tagged-union codec; decodes to the union of its variant struct types. */
  export type Codec<K extends string = string, V extends ConstantTagged<K>[] = ConstantTagged<K>[]> = Shape<K, V> &
    L.Codec.Type<TaggedDecoded<V>, TaggedEncodable<V>>

  /** Fixed-size tagged union codec; sized to `tag.s + max(variant.s)`. */
  export type Sized<K extends string = string, V extends ConstantTagged<K>[] = ConstantTagged<K>[]> = Shape<K, V> &
    L.Codec.Sized<TaggedDecoded<V>, TaggedEncodable<V>, number>
}

// ---------------- Runtime ----------------

const _keyed = (variants: L.RecordCodec, opts: any, padded: boolean): any => {
  const keys = Object.keys(variants)
  if (!keys.length) throw new RangeError('keyed: at least one variant required')

  const tag: L.Codec.Type<number> = opts?.tag ?? L._u8c
  const tagS = L._sz(tag)
  _assertTagRange(tag, keys.length)
  const idxOf = new Map(keys.map((k, i) => [k, i]))
  const vs = variants as any

  const c: any = { label: 'keyed', shape: { variants, tag } }

  // Exact-one-key check: `undefined` values are ignored, but two or more non-undefined keys throw.
  const pick = (v: any): string => {
    let chosen: string | undefined
    for (const k of keys) {
      if (v[k] === undefined) continue
      if (chosen !== undefined) throw new RangeError(`keyed: multiple variant keys set ('${chosen}', '${k}')`)
      chosen = k
    }
    if (chosen === undefined) throw new Error('keyed: no variant set')
    return chosen
  }

  if (!padded) {
    c.e = (w: L.Codec.Writer, v: any) => {
      const chosen = pick(v)
      if (tagS) w.ensure(tagS)
      tag.e(w, idxOf.get(chosen)!)
      vs[chosen].e(w, v[chosen])
    }
    c.d = (r: L.Codec.Reader) => {
      if (tagS) r.ensure(tagS)
      const i = tag.d(r)
      if (i < 0 || i >= keys.length) {
        throw new RangeError(`keyed: tag index ${i} out of bounds [0, ${keys.length})`)
      }
      const k = keys[i]!
      return { [k]: vs[k].d(r) }
    }
    return c
  }

  const maxSize = _maxSized(variants)
  const total = tagS + maxSize
  c.s = total
  c.e = (w: L.Codec.Writer, v: any) => {
    const chosen = pick(v)
    w.ensure(total)
    tag.e(w, idxOf.get(chosen)!)
    const payloadStart = w.pos
    vs[chosen].e(w, v[chosen])
    const slotEnd = payloadStart + maxSize
    if (w.pos < slotEnd) {
      w.buf.fill(0, w.pos, slotEnd)
      w.pos = slotEnd
    }
  }
  c.d = (r: L.Codec.Reader) => {
    if (tagS) r.ensure(tagS)
    const i = tag.d(r)
    if (i < 0 || i >= keys.length) {
      throw new RangeError(`keyed: tag index ${i} out of bounds [0, ${keys.length})`)
    }
    const k = keys[i]!
    const slotStart = r.pos
    const savedEnd = r.end
    r.end = slotStart + maxSize
    try {
      const val = vs[k].d(r)
      r.pos = slotStart + maxSize
      return { [k]: val }
    } finally {
      r.end = savedEnd
    }
  }
  return c
}

const _tagged = (key: string, variants: any[], opts: any, padded: boolean): any => {
  const { tag, byValue, mapped, maxSize, peekIdx } = _collectVariants(key, variants, opts, padded)

  const c: tagged.Shape<any, any[]> = {
    label: 'tagged',
    shape: { variants, tag },
  }

  if (!padded) {
    const dc = c as tagged.Codec<any, any[]>
    dc.e = (w: L.Codec.Writer, v: any) => {
      const idx = byValue.get(v[key])
      if (idx === undefined) throw new RangeError(`tagged: unknown tag value ${JSON.stringify(v[key])}`)
      mapped[idx]!.e(w, v)
    }
    dc.d = (r: L.Codec.Reader) => mapped[peekIdx(r)]!.d(r)
    return dc
  }

  const ss = c as tagged.Sized<any, any[]>
  ss.s = maxSize
  ss.e = (w: L.Codec.Writer, v: any) => {
    const idx = byValue.get(v[key])!
    const start = w.pos
    mapped[idx]!.e(w, v)
    const end = start + maxSize
    if (w.pos < end) {
      w.buf.fill(0, w.pos, end)
      w.pos = end
    }
  }
  ss.d = (r: L.Codec.Reader) => {
    const idx = peekIdx(r)
    return mapped[idx]!.d(r)
  }
  return ss
}

const _collectVariants = (key: string, variants: any[], opts: any, padded: boolean) => {
  const count = variants.length
  if (!count) throw new RangeError('tagged: at least one variant required')

  const idxC = opts?.tag ?? L._u8c
  const litTagS = L._sz(idxC)
  const tagCodec = {
    e: (w: L.Codec.Writer, v: any) => idxC.e(w, byValue.get(v)!),
    d: (r: L.Codec.Reader) => byIdx[idxC.d(r)],
  }
  if (L.is.sized(idxC)) (tagCodec as any).s = idxC.s

  // Validate variants & build value→idx map; capture variant 0's tag-field shape.
  const byValue = new Map<any, number>()
  const mapped = new Array<any>(count)
  const byIdx = new Array<any>(count)

  let fixedS = opts?.tag ? L.is.sized(opts.tag) : true
  let isLit = false
  let isConst = false
  let maxS = 0
  let tagS = 0

  for (let i = 0; i < count; i++) {
    let tf = variants[i]!.shape[key] as any
    let s = 0

    if (L.is.literal(tf)) {
      if (isConst) throw new TypeError(`Must use same codec type for tag fields`)
      isLit = true
      s = litTagS
      mapped[i] = struct({ ...variants[i]!.shape, [key]: tagCodec })
    } else if (L.is.constant(tf)) {
      if (isLit) throw new TypeError(`Must use same codec type for tag fields`)
      isConst = true
      s = tf.s
      mapped[i] = variants[i]!
    } else throw new TypeError(`tagged: variant ${i} must have a literal/constant at '${key}'`)

    if (i === 0) tagS = s
    else if (tagS !== s) {
      throw new TypeError(`tagged: tag field size inconsistent (variant 0: ${tagS}, variant ${i}: ${tf.s})`)
    }

    if (fixedS && L.is.sized(variants[i])) maxS = Math.max(maxS, variants[i]!.s)
    else {
      if (padded) throw new TypeError(`tagged: variant ${i} is not sized`)
      fixedS = false
    }

    if (byValue.has(tf.value)) {
      throw new RangeError(`tagged: duplicate tag value at variants ${byValue.get(tf.value)} and ${i}`)
    }
    byValue.set(tf.value, i)
    byIdx[i] = tf.value
  }

  const constInner = mapped[0].shape[key]?.shape?.inner
  const constDec = (r: L.Codec.Reader) => {
    const v = constInner.d(r)
    const i = byValue.get(v)
    if (i === undefined || i < 0 || i >= count) {
      if (v !== undefined) throw new RangeError(`tagged: unknown tag value ${JSON.stringify(v)}`)
      throw new RangeError(`tagged: tag index ${i} out of bounds [0, ${count})`)
    }
    return i
  }

  const tag = isLit ? idxC : constInner
  const peekIdx = _peak<number>(isLit ? idxC.d : constDec)

  const maxSize = maxS + tagS

  return { count, byValue, byIdx, mapped, maxSize, peekIdx, tag }
}

// ---------------- Setup helpers ----------------
const _peak =
  <T>(c: L.Codec.Decoder<T>['d']) =>
  (r: L.Codec.Reader) => {
    const start = r.pos
    const v = c(r)
    r.pos = start
    return v
  }

/** Asserts `n` variants fit in `tag`'s value range. */
const _assertTagRange = (tag: L.Codec.Type<number>, n: number) => {
  if (n - 1 > L._lenMax(tag)) throw new RangeError(`keyed: ${n} variants exceeds tag codec range`)
}

/** Validates every variant is sized and returns the max `.s`. */
const _maxSized = (vs: any): number => {
  let m = 0
  for (const k of Object.keys(vs)) {
    const v = vs[k]
    if (!L.is.sized(v)) throw new TypeError(`keyed.fixed: variant '${k}' must be sized`)
    if (v.s > m) m = v.s
  }
  return m
}

// ---------------- Helper types ----------------
type StructWithTag<T extends string = string, V extends L.Codec.Constant<any> = L.Codec.Constant<any>> = L.Codec.Shape<
  string,
  { [K in T]: V }
>

type TaggedDecoded<S extends StructWithTag[]> = { [K in keyof S]: L.Codec.Decoded<S[K]> }[number]
type TaggedEncodable<S extends StructWithTag[]> = { [K in keyof S]: L.Codec.Encodable<S[K]> }[number]

type KeyedDecoded<V> = { [K in keyof V]: { [P in K]: L.Codec.Decoded<V[K]> } }[keyof V]
type KeyedEncodable<V> = { [K in keyof V]: { [P in K]: L.Codec.Encodable<V[K]> } }[keyof V]

type ConstantTagged<K extends string> = L.Codec.Shape<string, { [_K in K]: L.Codec.Constant<any> }> &
  L.Codec.Type<any, any>
