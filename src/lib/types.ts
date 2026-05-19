import { Codec, Optional, Decoded, Encodable, Shape, Sized, Unframed, Literal } from '../types.js'

export type CompositCodec =
  | StructCodec
  | ListCodec
  | ArrayCodec
  | TupleCodec
  | MapCodec
  | SetCodec
  | LazyCodec
  | OverlayCodec
  | TaggedCodec
  | PaddedCodec
  | FramedCodec

export type ShapeKinds =
  | StructShape
  | ListShape
  | ArrayShape
  | TupleShape
  | MapShape
  | SetShape
  | LazyShape
  | OverlayShape
  | TaggedShape
  | PaddedShape
  | FramedShape

export const isShape = (c: object): c is ShapeKinds => 'shape' in c

/** Factory for a fixed-size scalar codec; pass type args to refine the decoded/encodable types. */
export type MakeScalar<S extends number, V = number> = {
  (): Sized<V, V, S>
  <D extends V = V, E = D>(): Sized<D, E, S>
}
/** Like `Scalar` but accepts an endianness flag; `le=true` selects little-endian (default is big-endian). */
export type MakeScalarEndian<S extends number, V = number> = {
  (le?: boolean): Sized<V, V, S>
  <D extends V = V, E = D>(le?: boolean): Sized<D, E, S>
}

// ---------------- Composite codec types ----------------
export type PaddedShape<C extends Codec<any, any> = Codec<any, any>> = Shape<'padded', { inner: C }>
export type PaddedCodec<D = any, E = D, N extends number = number> = Sized<D, E, N> & PaddedShape<Codec<D, E>>

export type FramedShape<C extends Codec<any, any> = Codec<any, any>> = Shape<'framed', { inner: C; lc: Codec<number> }>
export type FramedCodec<D = any, E = D> = Codec<D, E> & FramedShape<Codec<D, E>>

export type TypedArrayShape<A extends ArrayConstructors> = Shape<'typed', { constructor: A; le: boolean }>
export type TypedArrayCodec<A extends ArrayConstructors> = TypedArrayShape<A> & Unframed<InstanceType<A>>

export type StructFields = Record<string, Codec<any>>
export type SizedFields = Record<string, Sized<any>>
export type StructDecoded<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Optional ? never : K]: Decoded<S[K]>
  }
>
export type StructEncodable<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Optional ? never : K]: Encodable<S[K]>
  }
>

/** Shape descriptor for a struct codec; carries the field map. */
export type StructShape<S extends StructFields = StructFields> = Shape<'struct', S>
/** Struct codec with at least one dynamic-size field. */
export type StructCodec<S extends StructFields = StructFields> = StructShape<S> &
  Codec<StructDecoded<S>, StructEncodable<S>>
/** Struct codec where every field is sized; itself has a static `s`. */
export type StructCodecSized<S extends SizedFields = SizedFields> = StructShape<S> &
  Sized<StructDecoded<S>, StructEncodable<S>>

/** Shape descriptor for a list codec; carries the item codec and length-prefix codec. */
export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', { item: S; len: Codec<number> }>
/** Length-prefixed array codec. */
export type ListCodec<S extends Codec<any> = Codec<any>> = ListShape<S> & Codec<Decoded<S>[], Encodable<S>[]>

/** Shape descriptor for a fixed-length array codec. */
export type ArrayShape<L extends number = number, S extends Sized<any> = Sized<any>> = Shape<
  'array',
  { item: S; size: L }
>
/** Fixed-length array codec; sized because both `size` and `item` are static. */
export type ArrayCodec<L extends number = number, S extends Sized<any> = Sized<any>> = ArrayShape<L, S> &
  Sized<Decoded<S>[] & { length: L }, Encodable<S>[] & { length: L }>

/** Shape descriptor for a tuple codec; carries the positional element codecs. */
export type TupleShape<T extends Codec<any>[] = Codec<any>[]> = Shape<'tuple', T>
/** Positional tuple codec; produces a fixed-length array. */
export type TupleCodec<T extends Codec<any>[] = Codec<any>[]> = TupleShape<T> &
  Codec<{ [K in keyof T]: Decoded<T[K]> }, { [K in keyof T]: Encodable<T[K]> }>
/** Tuple codec where every element is sized. */
export type TupleSized<T extends Sized<any>[] = Sized<any>[]> = TupleShape<T> &
  Sized<{ [K in keyof T]: Decoded<T[K]> }, { [K in keyof T]: Encodable<T[K]> }>

/** Shape descriptor for a `Map` codec; carries the key and value codecs. */
export type MapShape<K extends Codec<any> = Codec<any>, V extends Codec<any> = Codec<any>> = Shape<
  'map',
  { key: K; value: V }
>
/** Greedy `Map` codec; decodes pairs until the surrounding frame ends. */
export type MapCodec<K extends Codec<any> = Codec<any>, V extends Codec<any> = Codec<any>> = MapShape<K, V> &
  Unframed<Map<Decoded<K>, Decoded<V>>, Map<Encodable<K>, Encodable<V>>>

/** Shape descriptor for a `Set` codec; carries the item codec. */
export type SetShape<S extends Codec<any> = Codec<any>> = Shape<'set', { item: S }>
/** Greedy `Set` codec; decodes items until the surrounding frame ends. */
export type SetCodec<S extends Codec<any> = Codec<any>> = SetShape<S> & Unframed<Set<Decoded<S>>, Set<Encodable<S>>>

/** Lazy codec. */
export type Lazy<D, E = D> = Codec<D, E> & Shape<'lazy', { inner: Codec<D, E> }>
/** Shape descriptor for a lazy codec. */
export type LazyShape<C extends Codec<any, any> = Codec<any, any>> = Shape<'lazy', { inner: C }>
/** Lazy codec. */
export type LazyCodec<C extends Codec<any, any> = Codec<any, any>> = LazyShape<C> & Omit<C, 'label' | 'shape'>

export type OverlayVariants = Record<string, Sized<any>>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type OverlayShape<S extends OverlayVariants = OverlayVariants> = Shape<'overlay', { shape: S }>
/** Discriminated-union codec; decodes to the union of its variants. */
export type OverlayCodec<V extends OverlayVariants = OverlayVariants> = OverlayShape<V> &
  Sized<
    { [K in keyof V]: { [P in K]: Decoded<V[K]> } }[keyof V],
    { [K in keyof V]: { [P in K]: Encodable<V[K]> } }[keyof V],
    number
  >

export type TaggedStructShape<T extends string> = StructShape<{ [K in T]: Literal<any> }>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type TaggedShape<T extends string = string, S extends TaggedStructShape<T>[] = TaggedStructShape<T>[]> = Shape<
  'tagged',
  { tag: Codec<number>; shape: S }
>
/** Discriminated-union codec; decodes to the union of its variants. */
export type TaggedCodec<
  T extends string = string,
  S extends TaggedStructShape<T>[] = TaggedStructShape<T>[],
> = TaggedShape<T, S> & Codec<{ [K in keyof S]: Decoded<S[K]> }[number], { [K in keyof S]: Encodable<S[K]> }[number]>

// ---------------- Utility types ----------------
export type Compute<T> = { [K in keyof T]: T[K] } & {}

export type ArrayConstructors = ArrayConstructorsMap[keyof ArrayConstructorsMap]
export type ArrayConstructorsMap = {
  Uint8Array: Uint8ArrayConstructor
  Int8Array: Int8ArrayConstructor
  Uint16Array: Uint16ArrayConstructor
  Int16Array: Int16ArrayConstructor
  Uint32Array: Uint32ArrayConstructor
  Int32Array: Int32ArrayConstructor
  Float32Array: Float32ArrayConstructor
  Float64Array: Float64ArrayConstructor
  BigInt64Array: BigInt64ArrayConstructor
  BigUint64Array: BigUint64ArrayConstructor
}
