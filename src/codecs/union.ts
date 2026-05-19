import * as L from '../lib/index.js'

type UnionKeyedTagDecoded<V> = { [K in keyof V]: { [P in K]: L.Decoded<V[K]> } }[keyof V]
type UnionKeyedTagEncodable<V> = { [K in keyof V]: { [P in K]: L.Encodable<V[K]> } }[keyof V]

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

export type UnionTaggedShape<
  K extends string = string,
  V extends L.ConstantTagged<K>[] = L.ConstantTagged<K>[],
> = L.Shape<'union-tagged', { variants: V; tag: TagValue<K, V[number]> }>

export type UnionTaggedSizedCodec<
  K extends string = string,
  V extends L.ConstantTagged<K>[] = L.ConstantTagged<K>[],
> = UnionTaggedShape<K, V> & L.Sized<TaggedDecoded<V>, TaggedEncodable<V>, number>

export type UnionTaggedCodec<
  K extends string = string,
  V extends L.ConstantTagged<K>[] = L.ConstantTagged<K>[],
> = UnionTaggedShape<K, V> & L.Codec<TaggedDecoded<V>, TaggedEncodable<V>>

/**
 * Fixed-size discriminated union: every variant occupies the same `maxSize + 1` byte slot
 * (1-byte tag + payload zero-padded to the largest variant). Decodes to `{ [k]: value }`.
 */
export const union: {
  <V extends L.RecordCodec>(variants: V, opts?: { tag?: L.Codec<number> }): UnionKeyedCodec<V>
  <const K extends string, const V extends L.ConstantTagged<K>[]>(
    key: K,
    variants: V,
    opts?: { tag?: L.Codec<number> },
  ): UnionTaggedCodec<K, V>
  padded: {
    <V extends L.RecordSized>(variants: V, opts?: { tag?: L.Sized<number> }): UnionKeyedSizedCodec<V>
    <const K extends string, const V extends (L.ConstantTagged<K> & L.Size)[]>(
      key: K,
      variants: V,
      opts?: { tag?: L.Sized<number> },
    ): UnionTaggedSizedCodec<K, V>
  }
} = ((...args: any[]) =>
  typeof args[0] === 'string'
    ? L._taggedUnion(args[0], args[1], args[2], false)
    : L._keyedUnion(args[0], args[1], false)) as any
;(union as any).padded = (...args: any[]) =>
  typeof args[0] === 'string' ? L._taggedUnion(args[0], args[1], args[2], true) : L._keyedUnion(args[0], args[1], true)

// ---------------- Helper types ----------------
type TagValue<K, V> = K extends keyof V ? (V[K] extends L.Constant<infer T> ? T : never) : never
type StructWithTag<T extends string = string, V extends L.Constant<any> = L.Constant<any>> = L.Shape<
  string,
  { [K in T]: V }
>

// type TaggedCodecShape<T extends string> = StructShape<{ [K in T]: L.Literal<any> }>
type TaggedDecoded<S extends StructWithTag[]> = { [K in keyof S]: L.Decoded<S[K]> }[number]
type TaggedEncodable<S extends StructWithTag[]> = { [K in keyof S]: L.Encodable<S[K]> }[number]
