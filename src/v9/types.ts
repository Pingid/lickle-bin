export type Writer = { dv: DataView; buf: Uint8Array; pos: number; grow(n: number): void }
export type Reader = { dv: DataView; buf: Uint8Array; pos: number; end: number; expected(n: number): void }

export type Encoder<E> = { e: (w: Writer, v: E) => void }
export type Decoder<D> = { d: (r: Reader) => D }
export type Codec<D, E = D> = Decoder<D> & Encoder<E>
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

export type Size<S extends number = number> = { s: S }
export type Opt = { optional: true }

export type Sized<D, E = D, S extends number = number> = Size<S> & Codec<D, E>
export type Literal<V> = { value: V } & Sized<V, V, 0>
export type Scalar<S extends number = number, D = number, E = D> = Sized<D, E, S>

export type Shape<K extends string, S> = { kind: K; shape: S }
export type ShapeCodec<K extends string, S, D, E = D> = Shape<K, S> & Codec<D, E>
export type ShapeSized<K extends string, S, D, E = D> = Shape<K, S> & Sized<D, E>
export type SeqShape<S> = { item: S; len: Codec<number> }

export const isSized = <D, E = D, S extends number = number>(c: Codec<D, E>): c is Size<S> & Codec<D, E> => 's' in c
export const noop = () => {}
