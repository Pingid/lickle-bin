import * as L from '../lib/index.js'

/** 1-byte boolean (alias for `u8`) */
export const bool: MakeScalar<1, boolean> = () => L._bool as any

/** 1-byte unsigned integer */
export const u8: MakeScalar<1, number> = () => L._u8c as any

/** 1-byte signed integer */
export const i8: MakeScalar<1, number> = () => L._i8c as any

/** 2-byte unsigned integer */
export const u16: MakeScalarEndian<2, number> = (le?: boolean) => (le ? L._u16Le : L._u16Be) as any

/** 2-byte signed integer */
export const i16: MakeScalarEndian<2, number> = (le?: boolean) => (le ? L._i16Le : L._i16Be) as any

/** 4-byte unsigned integer */
export const u32: MakeScalarEndian<4, number> = (le?: boolean) => (le ? L._u32Le : L._u32Be) as any

/** 4-byte signed integer */
export const i32: MakeScalarEndian<4, number> = (le?: boolean) => (le ? L._i32Le : L._i32Be) as any

/** 4-byte float */
export const f32: MakeScalarEndian<4, number> = (le?: boolean) => (le ? L._f32Le : L._f32Be) as any

/** 8-byte signed integer */
export const i64: MakeScalarEndian<8, bigint> = (le?: boolean) => (le ? L._bi64Le : L._bi64Be) as any

/** 8-byte unsigned integer */
export const u64: MakeScalarEndian<8, bigint> = (le?: boolean) => (le ? L._bu64Le : L._bu64Be) as any

/** 8-byte float */
export const f64: MakeScalarEndian<8, number> = (le?: boolean) => (le ? L._f64Le : L._f64Be) as any

/** LEB128, 1–5 bytes */
export const varint: {
  /** LEB128, 1–5 bytes */
  (): L.Codec<number>
  /** Refined decoded/encodable LEB128 codec. `L.Codec<Decoded, Encodable>` */
  <D extends number = number, E = D>(): L.Codec<D, E>
} = (): L.Codec<number> => L._varint

// ---------------- Helper types ----------------
type MakeScalar<S extends number, V = number> = {
  /** Fixed-size scalar `L.Sized<Decoded, Encodable, Size>` */
  (): L.Sized<V, V, S>
  /** Refined decoded/encodable scalar `L.Sized<Decoded, Encodable, Size>` */
  <D extends V = V, E = D>(): L.Sized<D, E, S>
}

type MakeScalarEndian<S extends number, V = number> = {
  /** Fixed-size endian-aware scalar codec. `L.Sized<Decoded, Encodable, Size>` */
  (le?: boolean): L.Sized<V, V, S>
  /** Refined decoded/encodable endian-aware scalar codec. `L.Sized<Decoded, Encodable, Size>` */
  <D extends V = V, E = D>(le?: boolean): L.Sized<D, E, S>
}
