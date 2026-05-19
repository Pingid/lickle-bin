import type * as C from './codecs/index.js'

export * from './codecs/index.js'

export type CompositCodec =
  | C.StructCodec
  | C.StructCodecSized
  | C.ListCodec
  | C.ArrayCodec
  | C.TupleCodec
  | C.TupleSized
  | C.MapCodec
  | C.SetCodec
  | C.LazyCodec
  | C.OverlayCodec
  | C.TaggedCodec
  | C.PaddedCodec
  | C.FramedCodec

export type ShapeKinds =
  | C.StructShape
  | C.ListShape
  | C.ArrayShape
  | C.TupleShape
  | C.MapShape
  | C.SetShape
  | C.LazyShape
  | C.OverlayShape
  | C.TaggedShape
  | C.PaddedShape
  | C.FramedShape
