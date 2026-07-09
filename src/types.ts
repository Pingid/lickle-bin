export declare namespace Codec {
  export interface Writer {
    dv: DataView
    buf: Uint8Array
    pos: number
    /** Make sure `n` bytes are usable here. */
    ensure(n: number): void
  }

  /** Buffered reader state */
  export interface Reader extends Writer {
    /** Exclusive upper bound. */
    end: number
  }

  // ---------------- Base codecs ----------------
  /** Half-codec that writes values of type `E` to a `Writer`. */
  export type Encoder<E> = { e: (w: Writer, v: E) => void }
  /** Half-codec that reads values of type `D` from a `Reader`. */
  export type Decoder<D> = { d: (r: Reader) => D }
  /** Bidirectional codec for value type `D`, with optional separate input type `E` for encoding. */
  export type Type<D, E = D> = Decoder<D> & Encoder<E>

  // ---------------- Inference ----------------
  /** Extracts the decoded value type from a `Codec`. */
  export type Decoded<T> = T extends Codec.Type<infer D, any> ? D : never
  /** Extracts the encodable input type from a `Codec`. */
  export type Encodable<T> = T extends Codec.Type<any, infer E> ? E : never

  // ---------------- Flags ----------------
  /** Marker for codecs whose encoded length is statically known (`s` bytes). */
  export type Size<S extends number = number> = { s: S }
  /** Marker for codecs whose encoded length is aligned to a byte boundary. */
  export type Aligned<S extends number = number> = { aligned: S }
  /** Marker for struct fields that may be omitted on encode (produced by `optional`). */
  export type Optional = { optional: true }
  /** Marker for codecs that decode all remaining bytes in the frame. */
  export type NoBounds = { unbounded: true }
  /** Tagged codec marker. */
  export type Labeled<K extends string> = { label: K }
  /** Tagged composite shape descriptor, `shape` carries its details. */
  export type Shape<K extends string, S> = Labeled<K> & { shape: S }

  // ---------------- Codec families ----------------
  /** Codec with a statically-known byte size `S`. */
  export type Sized<D, E = D, S extends number = number> = Size<S> & Codec.Type<D, E>
  /** Codec that always decodes to a fixed value. */
  export type Constant<V, S extends number = number> = { value: V } & Sized<V, V, S>
  /** Zero-byte codec that always decodes to a fixed value. */
  export type Literal<V> = Constant<V, 0>
  /** Greedy codec that decodes all remaining bytes in the frame. */
  export type Unframed<D, E = D> = NoBounds & Codec.Type<D, E>

  /** Labeled codec. */
  export type Label<K extends string, C> = Labeled<K> & C

  /** Marker for codecs that can be composed into a struct or tuple. */
  export type Bounded<C> = C extends NoBounds
    ? ['error: greedy codec must be wrapped in sized() or framed() to be composable', C]
    : C

  /** Helper type to filter out codecs with a `shape` property */
  export type NoShape<T> = T extends Codec.Type<any> & { shape?: undefined } ? T : never
}
