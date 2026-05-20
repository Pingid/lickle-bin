import type { Codec, Optional, Decoded, Encodable, Sized, Literal } from '../types.js'
import type * as C from '../codecs/index.js'

export type Compute<T> = { [K in keyof T]: T[K] } & {}

export type RecordCodec = Record<string, Codec<any>>
export type RecordSized = Record<string, Sized<any>>
export type RecordTagged<K extends string> = Record<K, Literal<any>>

export type DecodedRecord<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Optional ? never : K]: Decoded<S[K]>
  }
>

export type EncodableRecord<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Optional ? never : K]: Encodable<S[K]>
  }
>

export type ShapeCodec =
  | C.StructCodec
  | C.StructCodecSized
  | C.ListCodec
  | C.ArrayCodec
  | C.TupleCodec
  | C.TupleSized
  | C.MapCodec
  | C.SetCodec
  | C.LazyCodec
  | C.UnionKeyedCodec
  | C.UnionTaggedCodec
  | C.PaddedCodec
  | C.FramedCodec
  | C.ConstantCodec

export type ShapeKinds =
  | C.StructShape
  | C.ListShape
  | C.ArrayShape
  | C.TupleShape
  | C.MapShape
  | C.SetShape
  | C.LazyShape
  | C.UnionKeyedShape
  | C.UnionTaggedShape
  | C.PaddedShape
  | C.FramedShape
  | C.ConstantShape
