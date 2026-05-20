import * as L from '../lib/index.js'
import { struct } from './composite.js'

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
  <V extends L.RecordCodec>(variants: V, opts?: { tag?: L.codec.Type<number> }): union.keyed.Codec<V>
  /** Tagged dynamic-size union over struct variants discriminated by a `literal`/`constant` at `key`. */
  <const K extends string, const V extends ConstantTagged<K>[]>(
    key: K,
    variants: V & L.BoundedRecord<V>,
    opts?: { tag?: L.codec.Type<number> },
  ): union.tagged.Codec<K, V>
  /**
   * Fixed-size variant of `union`: every encoding occupies the same `tag + maxVariant.s` bytes,
   * with shorter variants zero-padded to the slot size. All variants must be sized.
   */
  fixed: {
    /** Keyed fixed-size union; produces a `Sized` codec with `s = tag.s + max(variant.s)`. */
    <V extends L.RecordSized>(variants: V, opts?: { tag?: L.codec.Sized<number> }): union.keyed.Sized<V>
    /** Tagged fixed-size union; produces a `Sized` codec, padding short variants to the largest. */
    <const K extends string, const V extends (ConstantTagged<K> & L.codec.Size)[]>(
      key: K,
      variants: V,
      opts?: { tag?: L.codec.Sized<number> },
    ): union.tagged.Sized<K, V>
  }
} = ((...args: any[]) =>
  typeof args[0] === 'string' ? _tagged(args[0], args[1], args[2], false) : _keyed(args[0], args[1], false)) as any
;(union as any).fixed = (...args: any[]) =>
  typeof args[0] === 'string' ? _tagged(args[0], args[1], args[2], true) : _keyed(args[0], args[1], true)

export declare namespace union {
  export namespace keyed {
    export type Shape<V extends L.RecordCodec = L.RecordCodec> = L.codec.Shape<
      'union-keyed',
      { variants: V; tag: L.codec.Type<number> }
    >
    export type Sized<V extends L.RecordSized = L.RecordSized> = Shape<V> &
      L.codec.Sized<UnionKeyedTagDecoded<V>, UnionKeyedTagEncodable<V>, number>
    export type Codec<V extends L.RecordCodec = L.RecordCodec> = Shape<V> &
      L.codec.Type<UnionKeyedTagDecoded<V>, UnionKeyedTagEncodable<V>>
  }
}

const _keyed = (variants: L.RecordCodec, opts: any, padded: boolean): any => {
  const keys = Object.keys(variants)
  if (!keys.length) throw new RangeError('union: at least one variant required')

  const tag: L.codec.Type<number> = opts?.tag ?? L._u8c
  const tagS = L._sz(tag)
  _assertTagRange(tag, keys.length)
  const idxOf = new Map(keys.map((k, i) => [k, i]))
  const vs = variants as any

  const c: any = { label: 'union-keyed', shape: { variants, tag } }

  if (!padded) {
    c.e = (w: L.codec.Writer, v: any) => {
      let chosen: string | undefined
      for (const k of keys)
        if (v[k] !== undefined) {
          chosen = k
          break
        }
      if (chosen === undefined) throw new Error('union: no variant set')
      if (tagS) w.ensure(tagS)
      tag.e(w, idxOf.get(chosen)!)
      vs[chosen].e(w, v[chosen])
    }
    c.d = (r: L.codec.Reader) => {
      if (tagS) r.ensure(tagS)
      const i = tag.d(r)
      if (i < 0 || i >= keys.length) {
        throw new RangeError(`union: tag index ${i} out of bounds [0, ${keys.length})`)
      }
      const k = keys[i]!
      return { [k]: vs[k].d(r) }
    }
    return c
  }

  const maxSize = _maxSized(variants)
  const total = tagS + maxSize
  c.s = total
  c.e = (w: L.codec.Writer, v: any) => {
    let chosen: string | undefined
    for (const k of keys)
      if (v[k] !== undefined) {
        chosen = k
        break
      }
    if (chosen === undefined) throw new Error('union: no variant set')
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
  c.d = (r: L.codec.Reader) => {
    if (tagS) r.ensure(tagS)
    const i = tag.d(r)
    if (i < 0 || i >= keys.length) {
      throw new RangeError(`union: tag index ${i} out of bounds [0, ${keys.length})`)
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

export declare namespace union {
  export namespace tagged {
    /** Shape descriptor for a tagged-union codec; carries the variant list and the value→idx tag codec. */
    export type Shape<K extends string = string, V extends ConstantTagged<K>[] = ConstantTagged<K>[]> = L.codec.Shape<
      'union-tagged',
      { variants: V; tag: L.codec.Type<any> }
    >

    /** Tagged-union codec; decodes to the union of its variant struct types. */
    export type Codec<K extends string = string, V extends ConstantTagged<K>[] = ConstantTagged<K>[]> = Shape<K, V> &
      L.codec.Type<TaggedDecoded<V>, TaggedEncodable<V>>

    /** Fixed-size tagged union codec; sized to `tag.s + max(variant.s)`. */
    export type Sized<K extends string = string, V extends ConstantTagged<K>[] = ConstantTagged<K>[]> = Shape<K, V> &
      L.codec.Sized<TaggedDecoded<V>, TaggedEncodable<V>, number>
  }
}

const _tagged = (key: string, variants: any[], opts: any, padded: boolean): any => {
  const { tag, byValue, mapped, maxSize, peekIdx } = _collectVariants(key, variants, opts, padded)

  const c: union.tagged.Shape<any, any[]> = {
    label: 'union-tagged',
    shape: { variants, tag },
  }

  if (!padded) {
    const dc = c as union.tagged.Codec<any, any[]>
    dc.e = (w: L.codec.Writer, v: any) => {
      const idx = byValue.get(v[key])
      if (idx === undefined) throw new RangeError(`union: unknown tag value ${JSON.stringify(v[key])}`)
      mapped[idx]!.e(w, v)
    }
    dc.d = (r: L.codec.Reader) => mapped[peekIdx(r)]!.d(r)
    return dc
  }

  const ss = c as union.tagged.Sized<any, any[]>
  ss.s = maxSize
  ss.e = (w: L.codec.Writer, v: any) => {
    const idx = byValue.get(v[key])!
    const start = w.pos
    mapped[idx]!.e(w, v)
    const end = start + maxSize
    if (w.pos < end) {
      w.buf.fill(0, w.pos, end)
      w.pos = end
    }
  }
  ss.d = (r: L.codec.Reader) => {
    const idx = peekIdx(r)
    return mapped[idx]!.d(r)
  }
  return ss
}

const _collectVariants = (key: string, variants: any[], opts: any, padded: boolean) => {
  const count = variants.length
  if (!count) throw new RangeError('union: at least one variant required')

  const idxC = opts?.tag ?? L._u8c
  const litTagS = L._sz(idxC)
  const tagCodec = {
    e: (w: L.codec.Writer, v: any) => idxC.e(w, byValue.get(v)!),
    d: (r: L.codec.Reader) => byIdx[idxC.d(r)],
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
    } else throw new TypeError(`union: variant ${i} must have a literal/constant at '${key}'`)

    if (i === 0) tagS = s
    else if (tagS !== s) {
      throw new TypeError(`union: tag field size inconsistent (variant 0: ${tagS}, variant ${i}: ${tf.s})`)
    }

    if (fixedS && L.is.sized(variants[i])) maxS = Math.max(maxS, variants[i]!.s)
    else {
      if (padded) throw new TypeError(`union: variant ${i} is not sized`)
      fixedS = false
    }

    if (byValue.has(tf.value)) {
      throw new RangeError(`union: duplicate tag value at variants ${byValue.get(tf.value)} and ${i}`)
    }
    byValue.set(tf.value, i)
    byIdx[i] = tf.value
  }

  const constInner = mapped[0].shape[key]?.shape?.inner
  const constDec = (r: L.codec.Reader) => {
    const v = constInner.d(r)
    const i = byValue.get(v)
    if (i === undefined || i < 0 || i >= count) {
      if (v !== undefined) throw new RangeError(`union: unknown tag value ${JSON.stringify(v)}`)
      throw new RangeError(`union: tag index ${i} out of bounds [0, ${count})`)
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
  <T>(c: L.codec.Decoder<T>['d']) =>
  (r: L.codec.Reader) => {
    const start = r.pos
    const v = c(r)
    r.pos = start
    return v
  }

/** Asserts `n` variants fit in `tag`'s value range. */
const _assertTagRange = (tag: L.codec.Type<number>, n: number) => {
  if (n - 1 > L._lenMax(tag)) throw new RangeError(`union: ${n} variants exceeds tag codec range`)
}

/** Validates every variant is sized and returns the max `.s`. */
const _maxSized = (vs: any): number => {
  let m = 0
  for (const k of Object.keys(vs)) {
    const v = vs[k]
    if (!L.is.sized(v)) throw new TypeError(`union.padded: variant '${k}' must be sized`)
    if (v.s > m) m = v.s
  }
  return m
}

// ---------------- Helper types ----------------
type StructWithTag<T extends string = string, V extends L.codec.Constant<any> = L.codec.Constant<any>> = L.codec.Shape<
  string,
  { [K in T]: V }
>

type TaggedDecoded<S extends StructWithTag[]> = { [K in keyof S]: L.codec.Decoded<S[K]> }[number]
type TaggedEncodable<S extends StructWithTag[]> = { [K in keyof S]: L.codec.Encodable<S[K]> }[number]

type UnionKeyedTagDecoded<V> = { [K in keyof V]: { [P in K]: L.codec.Decoded<V[K]> } }[keyof V]
type UnionKeyedTagEncodable<V> = { [K in keyof V]: { [P in K]: L.codec.Encodable<V[K]> } }[keyof V]

type ConstantTagged<K extends string> = L.codec.Shape<string, { [_K in K]: L.codec.Constant<any> }> &
  L.codec.Type<any, any>
