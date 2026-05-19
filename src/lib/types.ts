import type { Codec, Optional, Decoded, Encodable, Sized, Literal, Bounded } from '../types.js'
import type * as C from '../codecs/index.js'

export type Compute<T> = { [K in keyof T]: T[K] } & {}

export type RecordCodec = Record<string, Codec<any>>
export type RecordSized = Record<string, Sized<any>>
export type RecordTagged<K extends string> = Record<K, Literal<any>>

export type BoundedRecord<S> = { [K in keyof S]: Bounded<S[K]> }

export type DecodedRecord<S> = [Extract<S[keyof S], Optional>] extends [never]
  ? { -readonly [K in keyof S]: Decoded<S[K]> }
  : Compute<
      { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Decoded<S[K]> } & {
        -readonly [K in keyof S as S[K] extends Optional ? never : K]: Decoded<S[K]>
      }
    >

export type EncodableRecord<S> = [Extract<S[keyof S], Optional>] extends [never]
  ? { -readonly [K in keyof S]: Encodable<S[K]> }
  : Compute<
      { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Encodable<S[K]> } & {
        -readonly [K in keyof S as S[K] extends Optional ? never : K]: Encodable<S[K]>
      }
    >

export type ShapeKindMap = {
  struct: C.StructShape
  list: C.ListShape
  array: C.ArrayShape
  tuple: C.TupleShape
  map: C.MapShape
  set: C.SetShape
  lazy: C.LazyShape
  padded: C.PaddedShape
  framed: C.FramedShape
  'union-keyed': C.UnionKeyedShape<RecordSized>
  'union-tagged': C.UnionTaggedShape<any, any[]>
  constant: C.ConstantShape
}
export type ShapeKinds = ShapeKindMap[keyof ShapeKindMap]

export type ShapeCodecKindMap = {
  struct: C.StructCodec
  list: C.ListCodec
  array: C.ArrayCodec
  tuple: C.TupleCodec
  map: C.MapCodec
  set: C.SetCodec
  lazy: C.LazyCodec
  padded: C.PaddedCodec
  framed: C.FramedCodec
  'union-keyed': C.UnionKeyedCodec
  'union-tagged': C.UnionTaggedCodec
  constant: C.ConstantCodec
}
export type ShapeCodecKinds = ShapeCodecKindMap[keyof ShapeCodecKindMap]
