import { Codec, Opt, Decoded, Encodable, Composite, Sized, Bounded, Unframed, Literal } from '../types.js'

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

export type Compute<T> = { [K in keyof T]: T[K] } & {}
export type StructFields = Record<string, Codec<any>>
export type SizedFields = Record<string, Sized<any>>
export type StructDecoded<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Opt ? never : K]: Decoded<S[K]>
  }
>
export type StructEncodable<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Opt ? never : K]: Encodable<S[K]>
  }
>

// ---------------- Composite codec types ----------------
export type PaddedCodec<D, E = D, N extends number = number> = Sized<D, E, N> & Composite<'padded', Codec<D, E>>
export type MakePadded = <D, E = D, N extends number = number>(inner: Codec<D, E>, size: N) => PaddedCodec<D, E, N>

export type LenOpt = { length?: Codec<number> }
export type FramedCodec<D, E = D> = Codec<D, E> & Composite<'framed', { inner: Codec<D, E>; lc: Codec<number> }>
export type MakeFramed = <D, E = D>(inner: Codec<D, E>, p?: LenOpt) => FramedCodec<D, E>

/** Shape descriptor for a struct codec; carries the field map. */
export type StructShape<S extends StructFields = StructFields> = Composite<'struct', S>
/** Struct codec with at least one dynamic-size field. */
export type StructCodec<S extends StructFields = StructFields> = StructShape<S> &
  Codec<StructDecoded<S>, StructEncodable<S>>
/** Struct codec where every field is sized; itself has a static `s`. */
export type StructCodecSized<S extends SizedFields = SizedFields> = StructShape<S> &
  Sized<StructDecoded<S>, StructEncodable<S>>
/** Encodes fields in declaration order; result is sized when every field is sized. */
export type MakeStruct = {
  <const S extends SizedFields>(shape: S & { [K in keyof S]: Bounded<S[K]> }): StructCodecSized<S>
  <const S extends StructFields>(shape: S & { [K in keyof S]: Bounded<S[K]> }): StructCodec<S>
}

export type MakeIntersect = {
  <const A extends StructShape<SizedFields>, const B extends StructShape<SizedFields>>(
    a: A,
    b: B,
  ): StructCodecSized<Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
  <const A extends StructShape, const B extends StructShape>(
    a: A,
    b: B,
  ): StructCodec<Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
}

export type MakePartial = <S extends StructFields>(str: StructShape<S>) => StructCodec<{ [K in keyof S]: Opt & S[K] }>

/** Shape descriptor for a list codec; carries the item codec and length-prefix codec. */
export type ListShape<S extends Codec<any> = Codec<any>> = Composite<'list', { item: S; len: Codec<number> }>
/** Length-prefixed array codec. */
export type ListCodec<S extends Codec<any> = Codec<any>> = ListShape<S> & Codec<Decoded<S>[], Encodable<S>[]>
export type MakeList = <S extends Codec<any>>(item: S & Bounded<S>, p?: { length?: Codec<number> }) => ListCodec<S>

/** Shape descriptor for a fixed-length array codec. */
export type ArrayShape<L extends number = number, S extends Sized<any> = Sized<any>> = Composite<
  'array',
  { item: S; size: L }
>
/** Fixed-length array codec; sized because both `size` and `item` are static. */
export type ArrayCodec<L extends number = number, S extends Sized<any> = Sized<any>> = ArrayShape<L, S> &
  Sized<Decoded<S>[] & { length: L }, Encodable<S>[] & { length: L }>
export type MakeArray = <S extends Sized<any, any>, L extends number>(item: S, size: L) => ArrayCodec<L, S>

/** Shape descriptor for a tuple codec; carries the positional element codecs. */
export type TupleShape<T extends Codec<any>[] = Codec<any>[]> = Composite<'tuple', T>
/** Positional tuple codec; produces a fixed-length array. */
export type TupleCodec<T extends Codec<any>[] = Codec<any>[]> = TupleShape<T> &
  Codec<{ [K in keyof T]: Decoded<T[K]> }, { [K in keyof T]: Encodable<T[K]> }>
/** Tuple codec where every element is sized. */
export type TupleSized<T extends Sized<any>[] = Sized<any>[]> = TupleShape<T> &
  Sized<{ [K in keyof T]: Decoded<T[K]> }, { [K in keyof T]: Encodable<T[K]> }>
/** Positional tuple of codecs; the result is sized when every element is sized. */
export type MakeTuple = {
  <const T extends Sized<any, any>[]>(...shape: T & { [K in keyof T]: Bounded<T[K]> }): TupleSized<T>
  <const T extends Codec<any>[]>(...shape: T & { [K in keyof T]: Bounded<T[K]> }): TupleCodec<T>
}

/** Shape descriptor for a `Map` codec; carries the key and value codecs. */
export type MapShape<K extends Codec<any> = Codec<any>, V extends Codec<any> = Codec<any>> = Composite<
  'map',
  { key: K; value: V }
>
/** Greedy `Map` codec; decodes pairs until the surrounding frame ends. */
export type MapCodec<K extends Codec<any> = Codec<any>, V extends Codec<any> = Codec<any>> = MapShape<K, V> &
  Unframed<Map<Decoded<K>, Decoded<V>>, Map<Encodable<K>, Encodable<V>>>
export type MakeMap = <K extends Codec<any>, V extends Codec<any>>(key: K, value: V) => MapCodec<K, V>

/** Shape descriptor for a `Set` codec; carries the item codec. */
export type SetShape<S extends Codec<any> = Codec<any>> = Composite<'set', { item: S }>
/** Greedy `Set` codec; decodes items until the surrounding frame ends. */
export type SetCodec<S extends Codec<any> = Codec<any>> = SetShape<S> & Unframed<Set<Decoded<S>>, Set<Encodable<S>>>
export type MakeSet = <S extends Codec<any>>(item: S) => SetCodec<S>

/** Lazy codec. */
export type Lazy<D, E = D> = Codec<D, E> & Composite<'lazy', Codec<D, E>>
/** Shape descriptor for a lazy codec. */
export type LazyShape<C extends Codec<any, any> = Codec<any, any>> = Composite<'lazy', C>
/** Lazy codec. */
export type LazyCodec<C extends Codec<any, any> = Codec<any, any>> = LazyShape<C> & Omit<C, 'kind' | 'shape'>
export type MakeLazy = <C extends Codec<any, any>>(fn: () => C) => LazyCodec<C>

export type OverlayVariants = Record<string, Sized<any>>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type OverlayShape<S extends OverlayVariants = OverlayVariants> = Composite<'overlay', { shape: S }>
/** Discriminated-union codec; decodes to the union of its variants. */
export type OverlayCodec<V extends OverlayVariants = OverlayVariants> = OverlayShape<V> &
  Sized<
    { [K in keyof V]: { [P in K]: Decoded<V[K]> } }[keyof V],
    { [K in keyof V]: { [P in K]: Encodable<V[K]> } }[keyof V],
    number
  >
export type MakeOverlay = <V extends OverlayVariants>(variants: V) => OverlayCodec<V>

export type Disc<T extends string> = StructShape<{ [K in T]: Literal<any> }>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type TaggedShape<T extends string = string, S extends Disc<T>[] = Disc<T>[]> = Composite<
  'tagged',
  { tag: Codec<number>; shape: S }
>
/** Discriminated-union codec; decodes to the union of its variants. */
export type TaggedCodec<T extends string = string, S extends Disc<T>[] = Disc<T>[]> = TaggedShape<T, S> &
  Codec<{ [K in keyof S]: Decoded<S[K]> }[number], { [K in keyof S]: Encodable<S[K]> }[number]>
export type MakeTagged = <T extends string, const S extends Disc<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: Codec<number> },
) => TaggedCodec<T, S>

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

export const isShape = (c: object): c is ShapeKinds => 'kind' in c
