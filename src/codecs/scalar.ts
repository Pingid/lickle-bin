import * as L from '../lib/index.js'

/** 1-byte boolean (alias for `u8`) */
export const bool: MakeScalar<'bool', 1, boolean> = () => L._bool as any

export declare namespace bool {
  export type Codec<V extends boolean = boolean> = Scalar<'bool', 1, V>
}

/** 1-byte unsigned integer */
export const u8: MakeScalar<'u8', 1, number> = () => L._u8c as any

export declare namespace u8 {
  export type Codec<V extends number = number> = Scalar<'u8', 1, V>
}

/** 1-byte signed integer */
export const i8: MakeScalar<'i8', 1, number> = () => L._i8c as any

export declare namespace i8 {
  export type Codec<V extends number = number> = Scalar<'i8', 1, V>
}

/** 2-byte unsigned integer */
export const u16: MakeScalarEndian<'u16', 2, number> = (le?: boolean) => (le ? L._u16Le : L._u16Be) as any

export declare namespace u16 {
  export type Codec<V extends number = number> = Scalar<'u16', 2, V>
}

/** 2-byte signed integer */
export const i16: MakeScalarEndian<'i16', 2, number> = (le?: boolean) => (le ? L._i16Le : L._i16Be) as any

export declare namespace i16 {
  export type Codec<V extends number = number> = Scalar<'i16', 2, V>
}

/** 4-byte unsigned integer */
export const u32: MakeScalarEndian<'u32', 4, number> = (le?: boolean) => (le ? L._u32Le : L._u32Be) as any

export declare namespace u32 {
  export type Codec<V extends number = number> = Scalar<'u32', 4, V>
}

/** 4-byte signed integer */
export const i32: MakeScalarEndian<'i32', 4, number> = (le?: boolean) => (le ? L._i32Le : L._i32Be) as any

export declare namespace i32 {
  export type Codec<V extends number = number> = Scalar<'i32', 4, V>
}

/** 4-byte float */
export const f32: MakeScalarEndian<'f32', 4, number> = (le?: boolean) => (le ? L._f32Le : L._f32Be) as any

export declare namespace f32 {
  export type Codec<V extends number = number> = Scalar<'f32', 4, V>
}

/** 8-byte signed integer */
export const i64: MakeScalarEndian<'i64', 8, bigint> = (le?: boolean) => (le ? L._bi64Le : L._bi64Be) as any

export declare namespace i64 {
  export type Codec<V extends bigint = bigint> = Scalar<'i64', 8, V>
}

/** 8-byte unsigned integer */
export const u64: MakeScalarEndian<'u64', 8, bigint> = (le?: boolean) => (le ? L._bu64Le : L._bu64Be) as any

export declare namespace u64 {
  export type Codec<V extends bigint = bigint> = Scalar<'u64', 8, V>
}

/** 8-byte float */
export const f64: MakeScalarEndian<'f64', 8, number> = (le?: boolean) => (le ? L._f64Le : L._f64Be) as any

export declare namespace f64 {
  export type Codec<V extends number = number> = Scalar<'f64', 8, V>
}

/** LEB128, 1–5 bytes */
export const varint: {
  /** LEB128, 1–5 bytes */
  (): varint.Codec
  /** Refined decoded/encodable LEB128 codec. `L.Codec<Decoded, Encodable>` */
  <D extends number = number, E = D>(): varint.Codec<D, E>
} = (): varint.Codec => L._varint

export declare namespace varint {
  export type Codec<D extends number = number, E = D> = L.codec.Label<'varint', L.codec.Type<D, E>>
}

// ---------------- Helper types ----------------
type Scalar<N extends string, S extends number = number, V = number> = L.codec.Label<N, L.codec.Sized<V, V, S>>

type MakeScalar<N extends string, S extends number = number, V = number> = {
  /** Fixed-size scalar `L.codec.Sized<Decoded, Encodable, Size>` */
  (): Scalar<N, S, V>
  /** Refined decoded/encodable scalar `L.codec.Sized<Decoded, Encodable, Size>` */
  <D extends V = V>(): Scalar<N, S, D>
}

type MakeScalarEndian<N extends string, S extends number = number, V = number> = {
  /** Fixed-size endian-aware scalar codec. `L.codec.Sized<Decoded, Encodable, Size>` */
  (le?: boolean): Scalar<N, S, V>
  /** Refined decoded/encodable endian-aware scalar codec. `L.codec.Sized<Decoded, Encodable, Size>` */
  <D extends V = V>(le?: boolean): Scalar<N, S, D>
}
