/** Buffered reader state */
export type Reader = Cursor & {
  /** Exclusive upper bound. */
  end: number
  /** Bounds-check; throws `RangeError` (or `DecodeError` in trace mode) when fewer than `n` bytes remain. */
  expects(n: number): void
  /** Enable trace mode. */
  trace?: boolean
}

/** Buffered writer state */
export type Writer = Cursor & {
  /** Ensures capacity for at least `n` bytes. */
  requires(n: number): void
}

export type Cursor = { dv: DataView; buf: Uint8Array; pos: number }

// ---------------- Flags ----------------
/** Marker for codecs whose encoded length is statically known (`s` bytes). */
export type Size<S extends number = number> = { s: S }
/** Marker for struct fields that may be omitted on encode (produced by `optional`). */
export type Optional = { optional: true }
/** Marker for codecs that decode all remaining bytes in the frame. */
export type NoBounds = { unbounded: true }
/** Tagged codec marker. */
export type Labeled<K extends string> = { label: K }
/** Tagged composite shape descriptor, `shape` carries its details. */
export type Shape<K extends string, S> = Labeled<K> & { shape: S }

// ---------------- Base codecs ----------------
/** Half-codec that writes values of type `E` to a `Writer`. */
export type Encoder<E> = { e: (w: Writer, v: E) => void }
/** Half-codec that reads values of type `D` from a `Reader`. */
export type Decoder<D> = { d: (r: Reader) => D }
/** Bidirectional codec for value type `D`, with optional separate input type `E` for encoding. */
export type Codec<D, E = D> = Decoder<D> & Encoder<E>

// ---------------- Codec families ----------------
/** Codec with a statically-known byte size `S`. */
export type Sized<D, E = D, S extends number = number> = Size<S> & Codec<D, E>
/** Zero-byte codec that always decodes to a fixed value. */
export type Literal<V> = { value: V } & Sized<V, V, 0>
/** Greedy codec that decodes all remaining bytes in the frame. */
export type Unframed<D, E = D> = NoBounds & Codec<D, E>

// ---------------- Inference ----------------
/** Extracts the decoded value type from a `Codec`. */
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
/** Extracts the encodable input type from a `Codec`. */
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

/** Marker for codecs that can be composed into a struct or tuple. */
export type Bounded<C> = C extends NoBounds
  ? ['error: greedy codec must be wrapped in sized() or framed() to be composable', C]
  : C

/** Labeled codec. */
export type Label<K extends string, C> = Labeled<K> & C
