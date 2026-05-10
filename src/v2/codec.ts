/** Writes bytes to a buffer, returning the number of bytes written. */
export type Write = { buf: Uint8Array; dv: DataView; pos: number }

/** Reads bytes from a buffer. */
export type Read = { buf: Uint8Array; dv: DataView; pos: number }

type Measure<E> = { m: (value: E) => number }
type Encode<E> = { e: (c: Write, value: E) => number }
type Decode<D> = { d: (r: Read) => D }

type Coder<D, E = D> = Encode<E> & Decode<D> & Measure<E>
type Stateful<S, D, E = D> = Coder<D, E> & { s: S }

type State = { scratch: Uint8Array; te: TextEncoder; td: TextDecoder; len: number }
const utf8: Stateful<State, string, string> = {
  s: { scratch: new Uint8Array(0), te: new TextEncoder(), td: new TextDecoder(), len: 0 },
  m(v) {
    const maxLen = v.length * 3
    if (this.s.scratch.length < maxLen) {
      this.s.scratch = new Uint8Array(maxLen)
    }
    const { written } = this.s.te.encodeInto(v, this.s.scratch)
    this.s.len = written
    return written
  },
  e(c) {
    c.buf.set(this.s.scratch.subarray(0, this.s.len), c.pos)
    return this.s.len
  },
  d(r) {
    const len = r.dv.getUint32(r.pos, true)
    const v = this.s.td.decode(r.buf.subarray(r.pos, r.pos + len))
    r.pos += len
    return v
  },
  // e(c, v) {
  //   const maxLen = v.length * 3
  //   const buf = scratch(maxLen)
  //   const { written } = te().encodeInto(v, buf)
  //   return written
  // },
  // d(r) {
  //   const n = this.m(r.buf.toString())
  //   const v = td().decode(r.buf.subarray(0, n))
  //   return v
  // },
}

// // const maxLen = v.length * 3
// // const buf = scratch(maxLen)

// // const utf8:

// /** Encodes a value, returning the number of bytes written. */
// export type Encoder<E> = { e: (C: Write, value: E) => number }
// /** Decodes a value. */
// export type Measurer<E, S extends Measure<E> = Measure<E>> = { c: () => S }
// /** Decodes a value. */
// export type Decoder<D> = { d: (r: Read) => D }

// /** Combined encoder/decoder. */
// export type Codec<D, E = D, S = void> = Decoder<D> & Encoder<E> & Measurer<E, S>
// /** Extracts codec's decoded type. */
// export type Decoded<T> = T extends Codec<infer D, any> ? D : never
// /** Extracts codec's encodable type. */
// export type Encodable<T> = T extends Codec<any, infer E> ? E : never

// // ---------------- Marker Types ----------------
// /** Codec with fixed byte size. */
// export type Size<S extends number = number> = { s: S }
// /** Codec for optional used for type inference on structs */
// export type Opt = { optional: true }

// // ---------------- Codec Variants ----------------
// /** Codec with fixed byte size. */
// export type Sized<D, E = D, S extends number = number> = Size<S> & Codec<D, E>
// /** Codec for a literal value that is not stored in the buffer. */
// export type Literal<V> = { value: V } & Sized<V, V, 0>
// /** Codec for a scalar value. */
// export type Scalar<S extends number = number, D = number, E = D> = Sized<D, E, S>

// // ---------------- Composite codec types ----------------
// export type Shape<K extends string, S> = { kind: K; shape: S }
// /** Shape for a codec. */
// export type ShapeCodec<K extends string, S, D, E = D> = Shape<K, S> & Codec<D, E>
// /** Shape for a sized codec. */
// export type ShapeSized<K extends string, S, D, E = D> = Shape<K, S> & Sized<D, E>
// /** Shape for a sequence codec. */
// export type SeqShape<S> = { item: S; len: Codec<number> }

// // ---------------- Struct helper types ----------------
// type Compute<T> = { [K in keyof T]: T[K] } & {}

// type StructFields = Record<string, Codec<any>>
// type SizedFields = Record<string, Sized<any>>

// type StructDecoded<S> = Compute<
//   { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Decoded<S[K]> } & {
//     -readonly [K in keyof S as S[K] extends Opt ? never : K]: Decoded<S[K]>
//   }
// >
// type StructEncodable<S> = Compute<
//   { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Encodable<S[K]> } & {
//     -readonly [K in keyof S as S[K] extends Opt ? never : K]: Encodable<S[K]>
//   }
// >

// /** Checks if a codec is a fixed-size codec. */
// export const isSized = <D, E = D, S extends number = number>(c: Codec<D, E>): c is Size<S> & Codec<D, E> => 's' in c

// /** Wraps an inner codec with a pair of mapping functions */
// // export const imap = <B extends Codec<any>, D>(
// //   inner: B,
// //   d: (v: Decoded<B>) => D,
// //   e: (v: D) => NoInfer<Encodable<B>>,
// // ): Compute<Omit<B, 'd' | 'e'> & Codec<D>> => ({ ...inner, e: (w, v) => inner.e(w, e(v)), d: (r) => d(inner.d(r)) })

// // export const fallback = <B extends Codec<any>>(inner: B, value: Decoded<B>): B => ({
// //   ...inner,
// //   d: (r) => {
// //     const pos = r.pos
// //     try {
// //       return inner.d(r)
// //     } catch {
// //       r.pos = pos
// //       return value
// //     }
// //   },
// // })

// // ---------------- Utility Functions ----------------
// /** @internal Creates a scalar codec for a numeric value. */
// const sized = <N extends number, D = number, E = D>(
//   n: N,
//   e: (dv: DataView, offset: number, v: D) => void,
//   d: (dv: DataView, offset: number) => D,
// ): Sized<D, E, N> & {
//   (): Sized<D, E, N>
//   <O extends D = D>(): Sized<O, O, N>
// } => {
//   const s: Sized<D, D, N> = {
//     s: n,
//     c: () => undefined,
//     m: () => n,
//     e: (w, v) => (e(w.dv, w.pos, v), n),
//     d: (c) => {
//       const v = d(c.dv, c.pos)
//       c.pos += n
//       return v
//     },
//   }
//   return Object.assign(() => s, s as any)
// }

// /** @internal Creates a scalar codec for a numeric value. */
// const scalarEnd = <S extends number, D = number, E = D>(
//   s: S,
//   e: (dv: DataView, offset: number, v: E, le?: boolean) => void,
//   d: (dv: DataView, offset: number, le?: boolean) => D,
// ): {
//   <const O extends number = number>(le?: boolean): Scalar<S, O, O>
//   (le?: boolean): Scalar<S, D, E>
//   Le: Scalar<S, D, E>
//   Be: Scalar<S, D, E>
// } => {
//   const create = (le?: boolean): Scalar<S, D, E> => ({
//     s,
//     e: (dv, o, v) => (e(dv, o, v, le), s),
//     d: (c) => {
//       const v = d(c.dv, c.pos, le)
//       c.pos += s
//       return v
//     },
//   })
//   const Le: Scalar<S, D, E> = create(true)
//   const Be: Scalar<S, D, E> = create(false)
//   const f = (le?: boolean): Scalar<S, D, E> => (le ? Le : Be)
//   f.Le = Le
//   f.Be = Be
//   return f
// }

// /** Creates a codec for a boolean value. */
// export const bool = sized<1, boolean>(
//   1,
//   (dv, o, v) => dv.setUint8(o, v ? 1 : 0),
//   (dv, o) => dv.getUint8(o) === 1,
// )

// /** Creates a codec for an 8-bit unsigned integer. */
// export const uint8 = sized(
//   1,
//   (dv, o, v) => dv.setUint8(o, v),
//   (dv, o) => dv.getUint8(o),
// )

// /** Creates a codec for an 8-bit signed integer. */
// export const int8 = sized(
//   1,
//   (dv, o, v) => dv.setInt8(o, v),
//   (dv, o) => dv.getInt8(o),
// )

// /** Creates a codec for a 16-bit unsigned integer. */
// export const uint16 = scalarEnd(
//   2,
//   (dv, o, v, le) => dv.setUint16(o, v, le),
//   (dv, o, le) => dv.getUint16(o, le),
// )

// /** Creates a codec for a 16-bit signed integer. */
// export const int16 = scalarEnd(
//   2,
//   (dv, o, v, le) => dv.setInt16(o, v, le),
//   (dv, o, le) => dv.getInt16(o, le),
// )

// /** Creates a codec for a 32-bit unsigned integer. */
// export const uint32 = scalarEnd(
//   4,
//   (dv, o, v, le) => dv.setUint32(o, v, le),
//   (dv, o, le) => dv.getUint32(o, le),
// )

// /** Creates a codec for a 32-bit signed integer. */
// export const int32 = scalarEnd(
//   4,
//   (dv, o, v, le) => dv.setInt32(o, v, le),
//   (dv, o, le) => dv.getInt32(o, le),
// )

// /** Creates a codec for a 32-bit float. */
// export const float32 = scalarEnd(
//   4,
//   (dv, o, v, le) => dv.setFloat32(o, v, le),
//   (dv, o, le) => dv.getFloat32(o, le),
// )

// /** Creates a codec for a 64-bit float. */
// export const float64 = scalarEnd(
//   8,
//   (dv, o, v, le) => dv.setFloat64(o, v, le),
//   (dv, o, le) => dv.getFloat64(o, le),
// )

// /** Creates a codec for a 64-bit signed BigInt. */
// export const bigInt64 = scalarEnd<8, bigint, bigint>(
//   8,
//   (dv, o, v, le) => dv.setBigInt64(o, v, le),
//   (dv, o, le) => dv.getBigInt64(o, le),
// )

// /** Creates a codec for a 64-bit unsigned BigInt. */
// export const bigUint64 = scalarEnd<8, bigint, bigint>(
//   8,
//   (dv, o, v, le) => dv.setBigUint64(o, v, le),
//   (dv, o, le) => dv.getBigUint64(o, le),
// )

// /** Creates a codec for a variable-length unsigned 32-bit integer (LEB128, 1-5 bytes). */
// export const varint: {
//   (): Codec<number>
//   <const O extends number = number>(): Codec<O>
// } = (): Codec<number> => ({
//   e: (dv, o, v) => {
//     let i = o
//     while (v >= 0x80) {
//       dv.setUint8(i++, (v & 0x7f) | 0x80)
//       v >>>= 7
//     }
//     dv.setUint8(i, v)
//     return i - o
//   },
//   d: (r) => {
//     let v = 0
//     let s = 0
//     let b: number
//     do {
//       b = uint8.d(r)
//       v |= (b & 0x7f) << s
//       s += 7
//     } while (b & 0x80)
//     return v >>> 0
//   },
// })

// /** Shared encoder/decoder */
// let _te: TextEncoder | undefined
// let _td: TextDecoder | undefined
// let _scratch: Uint8Array | undefined
// const te = () => (_te ??= new TextEncoder())
// const td = () => (_td ??= new TextDecoder())
// const scratch = (n: number) => {
//   if (!_scratch || _scratch.length < n) _scratch = new Uint8Array(n)
//   return _scratch
// }
// /** Returns a Uint8Array view onto a DataView's range, without copying. */
// const _buf = (dv: DataView, o: number, n: number) => new Uint8Array(dv.buffer, dv.byteOffset + o, n)

// type LenOpt = { length?: Codec<number> }

// // /** Builds a length-prefixed byte array codec using the provided length codec. */
// // const lpBytes = (length?: LenOpt): Codec<Uint8Array> => {
// //   const lc = length?.length ?? varint()
// //   return {
// //     e: (w, v) => lc.e(w, v.length) + w.write(v.length, (dv, o) => _buf(dv, o, v.length).set(v)),
// //     d: (r) => r.read(lc.d(r), (dv, o, e) => _buf(dv, o, e - o)),
// //   }
// // }

// // /** Creates a codec for a dynamic or fixed-size byte array. */
// // export const bytes: {
// //   (): Codec<Uint8Array>
// //   <const N extends number = number>(p: { sized: N }): Codec<Uint8Array> & Size<N>
// //   (p: LenOpt): Codec<Uint8Array>
// // } = (p?: { sized?: number } & LenOpt) => {
// //   if (typeof p?.sized === 'number') {
// //     const n = p.sized
// //     const tp: Codec<Uint8Array> & Size<number> = {
// //       s: n,
// //       e: (w, v) => w.write(n, (dv, o) => _buf(dv, o, n).set(v)),
// //       d: (r) => r.read(n, (dv, o) => _buf(dv, o, n).slice()),
// //     }
// //     return tp as any
// //   }
// //   return lpBytes(p as LenOpt)
// // }

// const lpUtf8 = (length?: LenOpt): Codec<string> => {
//   const lc = length?.length ?? varint()
//   return {
//     e: (dv, o, v) => {
//       const maxLen = v.length * 3
//       const buf = scratch(maxLen)
//       const { written } = te().encodeInto(v, buf)
//       _buf(dv, o, written).set(buf.subarray(0, written))
//       return lc.e(dv, o, written) + written
//     },
//     d: (c) => {
//       const n = lc.d(c)
//       const buf = _buf(c.dv, c.pos, n)
//       const v = td().decode(buf)
//       c.pos += n
//       return v.replace(/\0+$/, '')
//     },
//   }
// }
// /** Creates a codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
// export const utf8: {
//   (): Codec<string>
//   <const T extends string = string>(): Codec<T>
//   // <const N extends number = number>(p: { sized: N }): Codec<string> & Size<N>
//   // <const T extends string = string, N extends number = number>(p: { sized: N }): Codec<T> & Size<N>
//   (p: LenOpt): Codec<string>
//   <const O extends string = string>(p: LenOpt): Codec<O>
// } = (p?: { sized?: number } & LenOpt) => {
//   // if (typeof p?.sized === 'number') {
//   //   const n = p.sized
//   //   const tp: Codec<string> & Size<number> = {
//   //     s: n,
//   //     e: (w, v) => w.write(n, (dv, o) => _buf(dv, o, n).set(te().encode(v))),
//   //     d: (r) =>
//   //       r.read(n, (dv, o) =>
//   //         td()
//   //           .decode(_buf(dv, o, n))
//   //           .replace(/\0+$/, ''),
//   //       ),
//   //   }
//   //   return tp as any
//   // }
//   return lpUtf8(p as LenOpt)
// }

// // /** Creates a zero-sized codec for a literal value that is not stored in the buffer. */
// // export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: () => 0, d: () => value, value })

// // /** Wraps a codec to make its value optional, prefixed by a byte indicating presence. Note null is not undefined should use nullable instead. */
// // export const optional: {
// //   <D, E = D>(inner: Sized<D, E>): Opt & Sized<D | undefined, E | undefined>
// //   <D, E = D>(inner: Codec<D, E>): Opt & Codec<D | undefined, E | undefined>
// // } = <D, E = D>(inner: Codec<D, E>) => {
// //   const e: Encoder<any>['e'] = (w, v) => (typeof v === 'undefined' ? uint8.e(w, 0) : uint8.e(w, 1) + inner.e(w, v))
// //   const d: Decoder<any>['d'] = (r) => (uint8.d(r) === 0 ? undefined : inner.d(r))
// //   const c: Codec<D | undefined, E | undefined> & Opt = { optional: true, e, d }
// //   if (isSized(inner)) {
// //     ;(c as Sized<D | undefined, E | undefined> & Opt).s = inner.s
// //     return c
// //   }
// //   return c as any
// // }

// // /** Wraps a codec to make its value nullable, prefixed by a byte indicating presence. */
// // export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => ({
// //   e: (w, v) => (v === null ? uint8.e(w, 0) : uint8.e(w, 1) + inner.e(w, v)),
// //   d: (r) => (uint8.d(r) === 0 ? null : inner.d(r)!),
// // })

// // // ---------------- Composite codecs ----------------

// export type StructShape<S extends StructFields = StructFields> = Shape<'struct', S>
// export type StructCodec<S extends StructFields> = ShapeCodec<'struct', S, StructDecoded<S>, StructEncodable<S>>
// export type StructSizedCodec<S extends SizedFields> = ShapeSized<'struct', S, StructDecoded<S>, StructEncodable<S>>

// /** Creates a codec for an object from a shape of codecs. */
// export const struct: {
//   <const S extends SizedFields>(shape: S): StructSizedCodec<S>
//   <const S extends StructFields>(shape: S): StructCodec<S>
// } = (shape: StructFields): any => {
//   const e: Encoder<any>['e'] = (dv, o, v) => {
//     let n = 0
//     for (const k in shape) n += shape[k]!.e(dv, o, v[k])
//     return n
//   }
//   const d: Decoder<any>['d'] = (r) => {
//     const o: any = {}
//     for (const k in shape) o[k] = shape[k]!.d(r)
//     return o
//   }

//   let s = 0
//   for (const k in shape) {
//     if (!isSized(shape[k]!)) {
//       const s: StructCodec<any> = { kind: 'struct', shape, e, d }
//       return s
//     }
//     s += shape[k]!.s
//   }

//   const sh = shape as SizedFields
//   const bc: StructSizedCodec<any> = { kind: 'struct', shape: sh, s, e, d }
//   return bc as any
// }

// // export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', SeqShape<S>>
// // export type ListCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<'list', SeqShape<S>, Decoded<S>[], Encodable<S>[]>

// // /** Creates a dynamic-length codec for a list of items, prefixed by the list's length. */
// // export const list = <S extends Codec<any>>(item: S, p?: { length?: Codec<number> }): ListCodec<S> => {
// //   const len = p?.length ?? varint()
// //   const e: Encoder<any>['e'] = (w, v) => {
// //     let n = len.e(w, v.length)
// //     for (let i = 0; i < v.length; i++) n += item.e(w, v[i]!)
// //     return n
// //   }
// //   const d: Decoder<any>['d'] = (r) => {
// //     const results = new Array(len.d(r))
// //     for (let i = 0; i < results.length; i++) results[i] = r.decode(item, i)
// //     return results
// //   }
// //   return { kind: 'list', shape: { item, len }, e, d }
// // }

// // export type ArrayShape<L extends number = number, S extends Sized<any> = Sized<any>> = Shape<
// //   'array',
// //   { item: S; size: L }
// // >
// // export type ArrayCodec<L extends number = number, S extends Sized<any> = Sized<any>> = ShapeSized<
// //   'array',
// //   { item: S; size: L },
// //   Decoded<S>[] & { length: L },
// //   Encodable<S>[] & { length: L }
// // >

// // /** Creates a fixed-size codec for a fixed-length array of fixed-size items, with no length prefix. */
// // export const array = <L extends number, S extends Sized<any, any>>(size: L, item: S): ArrayCodec<L, S> => ({
// //   kind: 'array',
// //   shape: { item, size },
// //   s: size * item.s,
// //   e: (w, v) => {
// //     let n = 0
// //     for (let i = 0; i < size; i++) n += item.e(w, v[i]!)
// //     return n
// //   },
// //   d: (r) => {
// //     const results = new Array(size)
// //     for (let i = 0; i < size; i++) results[i] = r.decode(item, i)
// //     return results as any
// //   },
// // })

// // /** Creates a codec for the intersection of multiple struct schemas. */
// // export const intersect: {
// //   <const A extends StructShape<SizedFields>, const B extends StructShape<SizedFields>>(
// //     a: A,
// //     b: B,
// //   ): StructSizedCodec<Compute<A['shape'] & B['shape']>>
// //   <const A extends StructShape<StructFields>, const B extends StructShape<StructFields>>(
// //     a: A,
// //     b: B,
// //   ): StructCodec<Compute<A['shape'] & B['shape']>>
// // } = (a: StructShape<any>, b: StructShape<any>): any => struct({ ...a.shape, ...b.shape })

// // /** Creates a codec for a partial object, where some fields may be missing. */
// // export const partial = <S extends StructFields>(str: StructShape<S>): StructCodec<{ [K in keyof S]: Opt & S[K] }> =>
// //   struct(Object.fromEntries(Object.entries(str.shape).map(([key, value]) => [key, optional(value)]))) as any

// // export type TupleShape<T extends Codec<any>[] = Codec<any>[]> = Shape<'tuple', T>
// // export type TupleCodec<T extends Codec<any>[]> = ShapeCodec<
// //   'tuple',
// //   T,
// //   { [K in keyof T]: Decoded<T[K]> },
// //   { [K in keyof T]: Encodable<T[K]> }
// // >
// // export type TupleSizedCodec<T extends Sized<any>[]> = ShapeSized<
// //   'tuple',
// //   T,
// //   { [K in keyof T]: Decoded<T[K]> },
// //   { [K in keyof T]: Encodable<T[K]> }
// // >

// // /** Creates a codec for a fixed-length array with elements of specific types. */
// // export const tuple: {
// //   <const T extends Sized<any, any>[]>(...shape: T): TupleSizedCodec<T>
// //   <const T extends Codec<any>[]>(...shape: T): TupleCodec<T>
// // } = (...shape: Codec<any>[]): any => {
// //   const e: Encoder<any>['e'] = (w, v) => {
// //     let n = 0
// //     for (let i = 0; i < shape.length; i++) n += shape[i]!.e(w, v[i]!)
// //     return n
// //   }
// //   const d: Decoder<any>['d'] = (r) => {
// //     const result: any = new Array(shape.length)
// //     for (let i = 0; i < shape.length; i++) result[i] = r.decode(shape[i]!, i)
// //     return result
// //   }
// //   let s = 0
// //   for (const c of shape) {
// //     if (!isSized(c)) {
// //       const s: TupleCodec<any> = { kind: 'tuple', shape, e, d }
// //       return s
// //     }
// //     s += c.s
// //   }
// //   const bc: TupleSizedCodec<any> = { kind: 'tuple', shape: shape as Sized<any>[], s, e, d }
// //   return bc as any
// // }

// // type DiscriminatedStruct<T extends string> = StructShape<{ [K in T]: Literal<any> }>
// // export type TaggedCodec<T extends string, S extends DiscriminatedStruct<T>[]> = ShapeCodec<
// //   'tagged',
// //   { tag: Codec<number>; shape: S },
// //   { [K in keyof S]: Decoded<S[K]> }[number],
// //   { [K in keyof S]: Encodable<S[K]> }[number]
// // >

// // /** Creates a codec for a taggedd union, prefixed by an integer indicating the variant. */
// // export const tagged = <T extends string, const S extends DiscriminatedStruct<T>[]>(
// //   tag: T,
// //   shape: S,
// //   p?: { tag?: Codec<number> },
// // ): TaggedCodec<T, S> => {
// //   const tc = p?.tag ?? uint8
// //   const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
// //   const tags = shape.map((s) => String(s.shape[tag].value))
// //   return {
// //     kind: 'tagged',
// //     shape: { tag: tc, shape },
// //     e: (w, v) => {
// //       const idx = idxm[(v as any)[tag]]
// //       return tc.e(w, idx) + (shape[idx] as any).e(w, v)
// //     },
// //     d: (r) => {
// //       const i = tc.d(r)
// //       return r.decode(shape[i]! as any, tags[i]!)
// //     },
// //   }
// // }

// // export type MapShape<K extends Codec<any>, V extends Codec<any>> = Shape<'map', { key: K; value: V }>
// // export type MapCodec<K extends Codec<any>, V extends Codec<any>> = ShapeCodec<
// //   'map',
// //   { key: K; value: V },
// //   Map<Decoded<K>, Decoded<V>>,
// //   Map<Encodable<K>, Encodable<V>>
// // >

// // /** Creates a codec for a `Map`, prefixed by the map's size, with separate codecs for keys and values. */
// // export const map = <K extends Codec<any>, V extends Codec<any>>(key: K, value: V, p?: LenOpt): MapCodec<K, V> => {
// //   const length = p?.length ?? varint()
// //   return {
// //     kind: 'map',
// //     shape: { key, value },
// //     e: (w, v) => {
// //       let n = length.e(w, v.size)
// //       for (const [k, val] of v) n += key.e(w, k as any) + value.e(w, val as any)
// //       return n
// //     },
// //     d: (r) => {
// //       const len = length.d(r)
// //       const result = new Map<any, any>()
// //       for (let i = 0; i < len; i++) result.set(r.decode(key, i), r.decode(value, i))
// //       return result
// //     },
// //   }
// // }

// // export type SetShape<S extends Codec<any> = Codec<any>> = Shape<'set', SeqShape<S>>
// // export type SetCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<
// //   'set',
// //   SeqShape<S>,
// //   Set<Decoded<S>>,
// //   Set<Encodable<S>>
// // >
// // /** Creates a codec for a `Set`, prefixed by the set's size. */
// // export const set = <S extends Codec<any>>(item: S, p?: LenOpt): SetCodec<S> => {
// //   const lc = p?.length ?? varint()
// //   return {
// //     kind: 'set',
// //     shape: { item, len: lc },
// //     e: (w, v) => {
// //       let n = lc.e(w, v.size)
// //       for (const it of v) n += item.e(w, it as any)
// //       return n
// //     },
// //     d: (r) => {
// //       const len = lc.d(r)
// //       const result = new Set<any>()
// //       for (let i = 0; i < len; i++) result.add(r.decode(item, i) as any)
// //       return result
// //     },
// //   }
// // }

// // /** Defers construction of an inner codec until first use, enabling recursive (self-referential) schemas. */
// // export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
// //   let inner: Codec<D, E> | undefined
// //   const get = () => (inner ??= fn())
// //   return {
// //     e: (w, v) => get().e(w, v),
// //     d: (r) => get().d(r) as D,
// //   }
// // }

// // /** Creates a codec for a dynamic-sized JSON encoded string. */
// // export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any
