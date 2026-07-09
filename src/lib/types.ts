import * as C from '../codecs/index.ts'
import type { Codec } from '../types.ts'

export type ScalarCodecKindMap = {
  bool: C.bool.Codec
  u8: C.u8.Codec
  u16: C.u16.Codec
  u32: C.u32.Codec
  u64: C.u64.Codec
  i8: C.i8.Codec
  i16: C.i16.Codec
  i32: C.i32.Codec
  i64: C.i64.Codec
  f32: C.f32.Codec
  f64: C.f64.Codec
  varint: C.varint.Codec
}

export type ScalarCodecKinds = ScalarCodecKindMap[keyof ScalarCodecKindMap]

export type ShapeCodecKindMap = {
  struct: C.struct.Codec
  list: C.list.Codec
  array: C.array.Codec
  tuple: C.tuple.Codec
  lazy: C.lazy.Codec
  padded: C.padded.Codec
  framed: C.framed.Codec
  keyed: C.keyed.Codec
  tagged: C.tagged.Codec
  constant: C.constant.Codec
  literal: C.literal.Codec
  transform: C.transform.Codec
  'typed.array': C.typed.array.Sized
  'typed.struct': C.typed.struct.Codec
}

export type ShapeCodecKinds = ShapeCodecKindMap[keyof ShapeCodecKindMap]

export type ShapeKindMap = {
  struct: C.struct.Shape
  list: C.list.Shape
  array: C.array.Shape
  tuple: C.tuple.Shape
  lazy: C.lazy.Shape
  padded: C.padded.Shape
  framed: C.framed.Shape
  keyed: C.keyed.Shape<RecordSized>
  tagged: C.tagged.Shape<any, any[]>
  constant: C.constant.Shape
  literal: C.literal.Shape
  transform: C.transform.Shape
  'typed.array': C.typed.array.Shape
  'typed.struct': C.typed.struct.Shape
}
export type ShapeKinds = ShapeKindMap[keyof ShapeKindMap]

// ---------------- Helper types ----------------
export type Compute<T> = { [K in keyof T]: T[K] } & {}
export type Intersect<U> = (U extends any ? (k: U) => void : never) extends (k: infer I) => void ? I : never
export type As<T, A> = T extends A ? T : never

export type RecordCodec = Record<string, Codec.Type<any> & Codec.Label<string, any>>
export type RecordSized = Record<string, Codec.Sized<any>>
export type RecordTagged<K extends string> = Record<K, Codec.Literal<any>>

export type BoundedRecord<S> = { [K in keyof S]: Codec.Bounded<S[K]> }

export type DecodedRecord<S> = [Extract<S[keyof S], Codec.Optional>] extends [never]
  ? { -readonly [K in keyof S]: Codec.Decoded<S[K]> }
  : Compute<
      { -readonly [K in keyof S as S[K] extends Codec.Optional ? K : never]?: Codec.Decoded<S[K]> } & {
        -readonly [K in keyof S as S[K] extends Codec.Optional ? never : K]: Codec.Decoded<S[K]>
      }
    >

export type EncodableRecord<S> = [Extract<S[keyof S], Codec.Optional>] extends [never]
  ? { -readonly [K in keyof S]: Codec.Encodable<S[K]> }
  : Compute<
      { -readonly [K in keyof S as S[K] extends Codec.Optional ? K : never]?: Codec.Encodable<S[K]> } & {
        -readonly [K in keyof S as S[K] extends Codec.Optional ? never : K]: Codec.Encodable<S[K]>
      }
    >
