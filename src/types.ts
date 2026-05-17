export type Writer = { dv: DataView; buf: Uint8Array; pos: number; grow(n: number): void }

/** Path-tracking state present on a reader created with `{ trace: true }`. */
export type Trace = { path: (string | number)[] }

export type Reader = {
  dv: DataView
  buf: Uint8Array
  pos: number
  end: number
  /** Bounds-check; throws `RangeError` (or `DecodeError` in trace mode) when
   * fewer than `n` bytes remain. */
  expected(n: number): void
  /**
   * `undefined` in default / trust mode. When the reader was created with
   * `{ trace: true }`, this holds a path stack that composites push to before
   * descending into a child and pop on success. On error, `expected` throws a
   * `DecodeError` carrying a snapshot of the stack.
   *
   * Default-mode `d` functions check `r.trace` once at entry; a single
   * truthy/falsy branch per composite-call costs nothing measurable.
   */
  trace?: Trace | undefined
}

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
export type Lazy<D, E = D> = Codec<D, E> & { get: () => Codec<D, E> }

export type Shape<K extends string, S> = { kind: K; shape: S }
export type ShapeCodec<K extends string, S, D, E = D> = Shape<K, S> & Codec<D, E>
export type ShapeSized<K extends string, S, D, E = D> = Shape<K, S> & Sized<D, E>
export type SeqShape<S> = { item: S; len: Codec<number> }
