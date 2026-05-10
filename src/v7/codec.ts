export type Writer = { dv: DataView; buf: Uint8Array; pos: number; grow(n: number): void }
export type Reader = { dv: DataView; buf: Uint8Array; pos: number; end: number }

export type Encoder<E> = { e: (w: Writer, v: E) => void }
export type Decoder<D> = { d: (r: Reader) => D }
export type Codec<D, E = D> = Decoder<D> & Encoder<E>
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

export type Size<S extends number = number> = { s: S }
export type Opt = { optional: true }

/**
 * v7: Sized codecs additionally expose `eU`/`dU` — "unchecked" variants that
 * skip the per-call grow / bounds-check. Composites that pre-grow (struct.eS,
 * array.e, list with sized item, …) call children's `eU`/`dU` so the inner
 * scalar reads/writes are bare DataView ops with zero redundant checks.
 *
 * - `e`/`d`  : safe at any call site; do their own grow / bounds-check.
 * - `eU`/`dU`: caller has guaranteed enough buffer / bytes. UB if called raw.
 *
 * For non-sized codecs, only `e`/`d` exist.
 */
export type Sized<D, E = D, S extends number = number> = Size<S> &
  Codec<D, E> & {
    eU: (w: Writer, v: E) => void
    dU: (r: Reader) => D
  }
export type Literal<V> = { value: V } & Sized<V, V, 0>
export type Scalar<S extends number = number, D = number, E = D> = Sized<D, E, S>

export type Shape<K extends string, S> = { kind: K; shape: S }
export type ShapeCodec<K extends string, S, D, E = D> = Shape<K, S> & Codec<D, E>
export type ShapeSized<K extends string, S, D, E = D> = Shape<K, S> & Sized<D, E>
export type SeqShape<S> = { item: S; len: Codec<number> }

type Compute<T> = { [K in keyof T]: T[K] } & {}
type StructFields = Record<string, Codec<any>>
type SizedFields = Record<string, Sized<any>>
type StructDecoded<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Opt ? never : K]: Decoded<S[K]>
  }
>
type StructEncodable<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Opt ? K : never]?: Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Opt ? never : K]: Encodable<S[K]>
  }
>

export const isSized = <D, E = D, S extends number = number>(c: Codec<D, E>): c is Size<S> & Codec<D, E> => 's' in c

export const imap = <B extends Codec<any>, D>(
  inner: B,
  d: (v: Decoded<B>) => D,
  e: (v: D) => NoInfer<Encodable<B>>,
): Compute<Omit<B, 'd' | 'e' | 'eU' | 'dU'> & Codec<D>> => {
  const c: any = { ...inner, e: (w: Writer, v: D) => inner.e(w, e(v)), d: (r: Reader) => d(inner.d(r)) }
  if (isSized(inner)) {
    const inU = inner as unknown as Sized<any>
    c.eU = (w: Writer, v: D) => inU.eU(w, e(v))
    c.dU = (r: Reader) => d(inU.dU(r))
  }
  return c
}

export const fallback = <B extends Codec<any>>(inner: B, value: Decoded<B>): B => ({
  ...inner,
  d: (r) => {
    const pos = r.pos
    try {
      return inner.d(r)
    } catch {
      r.pos = pos
      return value
    }
  },
})

// Each scalar carries four hand-inlined methods:
//   e/d   : safe at any call site (do their own grow / bounds-check inline)
//   eU/dU : "unchecked" — caller has already grown / bounds-checked
// Composites with all-sized children use eU/dU on every primitive.

const _ck = (r: Reader, n: number) => {
  if (r.pos + n > r.end) throw new RangeError(`Expected ${r.pos + n} bytes, got ${r.end}`)
}

const _gr = (w: Writer, n: number) => {
  if (w.pos + n > w.buf.length) w.grow(n)
}

const _u8c: Scalar<1> = {
  s: 1,
  e: (w, v) => {
    if (w.pos + 1 > w.buf.length) w.grow(1)
    w.dv.setUint8(w.pos, v)
    w.pos += 1
  },
  eU: (w, v) => (w.dv.setUint8(w.pos, v), (w.pos += 1)),
  d: (r) => {
    if (r.pos + 1 > r.end) throw new RangeError(`Expected ${r.pos + 1} bytes, got ${r.end}`)
    const v = r.dv.getUint8(r.pos)
    r.pos += 1
    return v
  },
  dU: (r) => r.dv.getUint8((r.pos += 1) - 1),
}
const _i8c: Scalar<1> = {
  s: 1,
  e: (w, v) => {
    if (w.pos + 1 > w.buf.length) w.grow(1)
    w.dv.setInt8(w.pos, v)
    w.pos += 1
  },
  eU: (w, v) => (w.dv.setInt8(w.pos, v), (w.pos += 1)),
  d: (r) => {
    if (r.pos + 1 > r.end) throw new RangeError(`Expected ${r.pos + 1} bytes, got ${r.end}`)
    const v = r.dv.getInt8(r.pos)
    r.pos += 1
    return v
  },
  dU: (r) => r.dv.getInt8((r.pos += 1) - 1),
}
const _u16Be: Scalar<2> = {
  s: 2,
  e: (w, v) => {
    if (w.pos + 2 > w.buf.length) w.grow(2)
    w.dv.setUint16(w.pos, v, false)
    w.pos += 2
  },
  eU: (w, v) => (w.dv.setUint16(w.pos, v, false), (w.pos += 2)),
  d: (r) => {
    if (r.pos + 2 > r.end) throw new RangeError(`Expected ${r.pos + 2} bytes, got ${r.end}`)
    const v = r.dv.getUint16(r.pos, false)
    r.pos += 2
    return v
  },
  dU: (r) => r.dv.getUint16((r.pos += 2) - 2, false),
}
const _u16Le: Scalar<2> = {
  s: 2,
  e: (w, v) => {
    if (w.pos + 2 > w.buf.length) w.grow(2)
    w.dv.setUint16(w.pos, v, true)
    w.pos += 2
  },
  eU: (w, v) => (w.dv.setUint16(w.pos, v, true), (w.pos += 2)),
  d: (r) => {
    if (r.pos + 2 > r.end) throw new RangeError(`Expected ${r.pos + 2} bytes, got ${r.end}`)
    const v = r.dv.getUint16(r.pos, true)
    r.pos += 2
    return v
  },
  dU: (r) => r.dv.getUint16((r.pos += 2) - 2, true),
}
const _i16Be: Scalar<2> = {
  s: 2,
  e: (w, v) => {
    if (w.pos + 2 > w.buf.length) w.grow(2)
    w.dv.setInt16(w.pos, v, false)
    w.pos += 2
  },
  eU: (w, v) => (w.dv.setInt16(w.pos, v, false), (w.pos += 2)),
  d: (r) => {
    if (r.pos + 2 > r.end) throw new RangeError(`Expected ${r.pos + 2} bytes, got ${r.end}`)
    const v = r.dv.getInt16(r.pos, false)
    r.pos += 2
    return v
  },
  dU: (r) => r.dv.getInt16((r.pos += 2) - 2, false),
}
const _i16Le: Scalar<2> = {
  s: 2,
  e: (w, v) => {
    if (w.pos + 2 > w.buf.length) w.grow(2)
    w.dv.setInt16(w.pos, v, true)
    w.pos += 2
  },
  eU: (w, v) => (w.dv.setInt16(w.pos, v, true), (w.pos += 2)),
  d: (r) => {
    if (r.pos + 2 > r.end) throw new RangeError(`Expected ${r.pos + 2} bytes, got ${r.end}`)
    const v = r.dv.getInt16(r.pos, true)
    r.pos += 2
    return v
  },
  dU: (r) => r.dv.getInt16((r.pos += 2) - 2, true),
}
const _u32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => {
    if (w.pos + 4 > w.buf.length) w.grow(4)
    w.dv.setUint32(w.pos, v, false)
    w.pos += 4
  },
  eU: (w, v) => (w.dv.setUint32(w.pos, v, false), (w.pos += 4)),
  d: (r) => {
    if (r.pos + 4 > r.end) throw new RangeError(`Expected ${r.pos + 4} bytes, got ${r.end}`)
    const v = r.dv.getUint32(r.pos, false)
    r.pos += 4
    return v
  },
  dU: (r) => r.dv.getUint32((r.pos += 4) - 4, false),
}
const _u32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => {
    if (w.pos + 4 > w.buf.length) w.grow(4)
    w.dv.setUint32(w.pos, v, true)
    w.pos += 4
  },
  eU: (w, v) => (w.dv.setUint32(w.pos, v, true), (w.pos += 4)),
  d: (r) => {
    if (r.pos + 4 > r.end) throw new RangeError(`Expected ${r.pos + 4} bytes, got ${r.end}`)
    const v = r.dv.getUint32(r.pos, true)
    r.pos += 4
    return v
  },
  dU: (r) => r.dv.getUint32((r.pos += 4) - 4, true),
}
const _i32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => {
    if (w.pos + 4 > w.buf.length) w.grow(4)
    w.dv.setInt32(w.pos, v, false)
    w.pos += 4
  },
  eU: (w, v) => (w.dv.setInt32(w.pos, v, false), (w.pos += 4)),
  d: (r) => {
    if (r.pos + 4 > r.end) throw new RangeError(`Expected ${r.pos + 4} bytes, got ${r.end}`)
    const v = r.dv.getInt32(r.pos, false)
    r.pos += 4
    return v
  },
  dU: (r) => r.dv.getInt32((r.pos += 4) - 4, false),
}
const _i32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => {
    if (w.pos + 4 > w.buf.length) w.grow(4)
    w.dv.setInt32(w.pos, v, true)
    w.pos += 4
  },
  eU: (w, v) => (w.dv.setInt32(w.pos, v, true), (w.pos += 4)),
  d: (r) => {
    if (r.pos + 4 > r.end) throw new RangeError(`Expected ${r.pos + 4} bytes, got ${r.end}`)
    const v = r.dv.getInt32(r.pos, true)
    r.pos += 4
    return v
  },
  dU: (r) => r.dv.getInt32((r.pos += 4) - 4, true),
}
const _f32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => {
    if (w.pos + 4 > w.buf.length) w.grow(4)
    w.dv.setFloat32(w.pos, v, false)
    w.pos += 4
  },
  eU: (w, v) => (w.dv.setFloat32(w.pos, v, false), (w.pos += 4)),
  d: (r) => {
    if (r.pos + 4 > r.end) throw new RangeError(`Expected ${r.pos + 4} bytes, got ${r.end}`)
    const v = r.dv.getFloat32(r.pos, false)
    r.pos += 4
    return v
  },
  dU: (r) => r.dv.getFloat32((r.pos += 4) - 4, false),
}
const _f32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => {
    if (w.pos + 4 > w.buf.length) w.grow(4)
    w.dv.setFloat32(w.pos, v, true)
    w.pos += 4
  },
  eU: (w, v) => (w.dv.setFloat32(w.pos, v, true), (w.pos += 4)),
  d: (r) => {
    if (r.pos + 4 > r.end) throw new RangeError(`Expected ${r.pos + 4} bytes, got ${r.end}`)
    const v = r.dv.getFloat32(r.pos, true)
    r.pos += 4
    return v
  },
  dU: (r) => r.dv.getFloat32((r.pos += 4) - 4, true),
}
const _f64Be: Scalar<8> = {
  s: 8,
  e: (w, v) => {
    if (w.pos + 8 > w.buf.length) w.grow(8)
    w.dv.setFloat64(w.pos, v, false)
    w.pos += 8
  },
  eU: (w, v) => (w.dv.setFloat64(w.pos, v, false), (w.pos += 8)),
  d: (r) => {
    if (r.pos + 8 > r.end) throw new RangeError(`Expected ${r.pos + 8} bytes, got ${r.end}`)
    const v = r.dv.getFloat64(r.pos, false)
    r.pos += 8
    return v
  },
  dU: (r) => r.dv.getFloat64((r.pos += 8) - 8, false),
}
const _f64Le: Scalar<8> = {
  s: 8,
  e: (w, v) => {
    if (w.pos + 8 > w.buf.length) w.grow(8)
    w.dv.setFloat64(w.pos, v, true)
    w.pos += 8
  },
  eU: (w, v) => (w.dv.setFloat64(w.pos, v, true), (w.pos += 8)),
  d: (r) => {
    if (r.pos + 8 > r.end) throw new RangeError(`Expected ${r.pos + 8} bytes, got ${r.end}`)
    const v = r.dv.getFloat64(r.pos, true)
    r.pos += 8
    return v
  },
  dU: (r) => r.dv.getFloat64((r.pos += 8) - 8, true),
}
const _bi64Be: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => {
    if (w.pos + 8 > w.buf.length) w.grow(8)
    w.dv.setBigInt64(w.pos, v, false)
    w.pos += 8
  },
  eU: (w, v) => (w.dv.setBigInt64(w.pos, v, false), (w.pos += 8)),
  d: (r) => {
    if (r.pos + 8 > r.end) throw new RangeError(`Expected ${r.pos + 8} bytes, got ${r.end}`)
    const v = r.dv.getBigInt64(r.pos, false)
    r.pos += 8
    return v
  },
  dU: (r) => r.dv.getBigInt64((r.pos += 8) - 8, false),
}
const _bi64Le: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => {
    if (w.pos + 8 > w.buf.length) w.grow(8)
    w.dv.setBigInt64(w.pos, v, true)
    w.pos += 8
  },
  eU: (w, v) => (w.dv.setBigInt64(w.pos, v, true), (w.pos += 8)),
  d: (r) => {
    if (r.pos + 8 > r.end) throw new RangeError(`Expected ${r.pos + 8} bytes, got ${r.end}`)
    const v = r.dv.getBigInt64(r.pos, true)
    r.pos += 8
    return v
  },
  dU: (r) => r.dv.getBigInt64((r.pos += 8) - 8, true),
}
const _bu64Be: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => {
    if (w.pos + 8 > w.buf.length) w.grow(8)
    w.dv.setBigUint64(w.pos, v, false)
    w.pos += 8
  },
  eU: (w, v) => (w.dv.setBigUint64(w.pos, v, false), (w.pos += 8)),
  d: (r) => {
    if (r.pos + 8 > r.end) throw new RangeError(`Expected ${r.pos + 8} bytes, got ${r.end}`)
    const v = r.dv.getBigUint64(r.pos, false)
    r.pos += 8
    return v
  },
  dU: (r) => r.dv.getBigUint64((r.pos += 8) - 8, false),
}
const _bu64Le: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => {
    if (w.pos + 8 > w.buf.length) w.grow(8)
    w.dv.setBigUint64(w.pos, v, true)
    w.pos += 8
  },
  eU: (w, v) => (w.dv.setBigUint64(w.pos, v, true), (w.pos += 8)),
  d: (r) => {
    if (r.pos + 8 > r.end) throw new RangeError(`Expected ${r.pos + 8} bytes, got ${r.end}`)
    const v = r.dv.getBigUint64(r.pos, true)
    r.pos += 8
    return v
  },
  dU: (r) => r.dv.getBigUint64((r.pos += 8) - 8, true),
}

export const uint8: { (): Scalar<1>; <const O extends number = number>(): Scalar<1, O> } = (): Scalar<1> => _u8c
export const int8: { (): Scalar<1>; <const O extends number = number>(): Scalar<1, O> } = (): Scalar<1> => _i8c
export const uint16: { (le?: boolean): Scalar<2>; <const O extends number = number>(le?: boolean): Scalar<2, O> } = (
  le?: boolean,
): Scalar<2> => (le ? _u16Le : _u16Be)
export const int16: { (le?: boolean): Scalar<2>; <const O extends number = number>(le?: boolean): Scalar<2, O> } = (
  le?: boolean,
): Scalar<2> => (le ? _i16Le : _i16Be)
export const uint32: { (le?: boolean): Scalar<4>; <const O extends number = number>(le?: boolean): Scalar<4, O> } = (
  le?: boolean,
): Scalar<4> => (le ? _u32Le : _u32Be)
export const int32: { (le?: boolean): Scalar<4>; <const O extends number = number>(le?: boolean): Scalar<4, O> } = (
  le?: boolean,
): Scalar<4> => (le ? _i32Le : _i32Be)
export const float32: { (le?: boolean): Scalar<4>; <const O extends number = number>(le?: boolean): Scalar<4, O> } = (
  le?: boolean,
): Scalar<4> => (le ? _f32Le : _f32Be)
export const float64: { (le?: boolean): Scalar<8>; <const O extends number = number>(le?: boolean): Scalar<8, O> } = (
  le?: boolean,
): Scalar<8> => (le ? _f64Le : _f64Be)
export const bigInt64: {
  (le?: boolean): Scalar<8, bigint>
  <const O extends bigint = bigint>(le?: boolean): Scalar<8, O>
} = (le?: boolean): Scalar<8, bigint> => (le ? _bi64Le : _bi64Be)
export const bigUint64: {
  (le?: boolean): Scalar<8, bigint>
  <const O extends bigint = bigint>(le?: boolean): Scalar<8, O>
} = (le?: boolean): Scalar<8, bigint> => (le ? _bu64Le : _bu64Be)

export const bool = (): Scalar<1, boolean> => ({
  s: 1,
  e: (w, v) => _u8.e(w, v ? 1 : 0),
  d: (r) => _u8.d(r) === 1,
})

export const varint: { (): Codec<number>; <const O extends number = number>(): Codec<O> } = (): Codec<number> => ({
  e: (w, v) => {
    const s = v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5
    w.grow(s)
    let o = w.pos
    while (v >= 0x80) {
      w.dv.setUint8(o++, (v & 0x7f) | 0x80)
      v >>>= 7
    }
    w.dv.setUint8(o, v)
    w.pos += s
  },
  d: (r) => {
    let v = 0
    let s = 0
    let b: number
    do {
      b = _u8.d(r)
      v |= (b & 0x7f) << s
      s += 7
    } while (b & 0x80)
    return v >>> 0
  },
})

const _u8 = uint8()

let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())

type LenOpt = { length?: Codec<number> }

const lpBytes = (length?: LenOpt): Codec<Uint8Array> => {
  const lc = length?.length ?? varint()
  return {
    e: (w, v) => {
      lc.e(w, v.length)
      w.grow(v.length)
      w.buf.set(v, w.pos)
      w.pos += v.length
    },
    d: (r) => {
      const n = lc.d(r)
      _ck(r, n)
      const v = r.buf.subarray(r.pos, r.pos + n)
      r.pos += n
      return v
    },
  }
}

export const bytes: {
  (): Codec<Uint8Array>
  <const N extends number = number>(p: { sized: N }): Codec<Uint8Array> & Size<N>
  (p: LenOpt): Codec<Uint8Array>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const eU: Sized<Uint8Array, Uint8Array, number>['eU'] = (w, v) => (w.buf.set(v, w.pos), (w.pos += n))
    const dU: Sized<Uint8Array, Uint8Array, number>['dU'] = (r) => {
      const v = r.buf.slice(r.pos, r.pos + n)
      r.pos += n
      return v
    }
    const tp: Sized<Uint8Array, Uint8Array, number> = {
      s: n,
      eU,
      dU,
      e: (w, v) => (_gr(w, n), eU(w, v)),
      d: (r) => (_ck(r, n), dU(r)),
    }
    return tp as any
  }
  return lpBytes(p as LenOpt)
}

const lpUtf8 = (length?: LenOpt): Codec<string> => {
  const lc = length?.length ?? varint()
  return {
    e: (w, v) => {
      // Worst case 3 bytes/char + max varint length, encoded straight into writer buf
      const max = v.length * 3
      // Reserve length-prefix slot (worst-case 5) + payload
      w.grow(max + 5)
      // Encode payload after a temp gap so we can write the real length once known
      const tmpStart = w.pos + 5
      const { written } = te().encodeInto(v, w.buf.subarray(tmpStart))
      // Emit varint length, then memmove payload tightly behind it
      const startPos = w.pos
      lc.e(w, written)
      const lcBytes = w.pos - startPos
      // If the length prefix is shorter than 5 bytes, slide the payload left
      if (lcBytes !== 5) w.buf.copyWithin(w.pos, tmpStart, tmpStart + written)
      w.pos += written
    },
    d: (r) => {
      const n = lc.d(r)
      _ck(r, n)
      const v = td().decode(r.buf.subarray(r.pos, r.pos + n))
      r.pos += n
      return v
    },
  }
}

export const utf8: {
  (): Codec<string>
  <const T extends string = string>(): Codec<T>
  <const N extends number = number>(p: { sized: N }): Codec<string> & Size<N>
  <const T extends string = string, N extends number = number>(p: { sized: N }): Codec<T> & Size<N>
  (p: LenOpt): Codec<string>
  <const O extends string = string>(p: LenOpt): Codec<O>
} = (p?: { sized?: number } & LenOpt) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const eU: Sized<string, string, number>['eU'] = (w, v) => (w.buf.set(te().encode(v), w.pos), (w.pos += n))
    const dU: Sized<string, string, number>['dU'] = (r) => {
      const v = td()
        .decode(r.buf.subarray(r.pos, r.pos + n))
        .replace(/\0+$/, '')
      r.pos += n
      return v
    }
    const tp: Sized<string, string, number> = {
      s: n,
      eU,
      dU,
      e: (w, v) => (_gr(w, n), eU(w, v)),
      d: (r) => (_ck(r, n), dU(r)),
    }
    return tp as any
  }
  return lpUtf8(p as LenOpt)
}

export const literal = <const O>(value: O): Literal<O> => ({
  s: 0,
  e: () => {},
  d: () => value,
  eU: () => {},
  dU: () => value,
  value,
})

// optional/nullable are intentionally NOT marked sized: the marker byte makes
// the encoded length variable (1 vs 1 + inner.s), so a struct containing one
// can't be safely pre-grown / pre-checked against a single fixed total.
export const optional: {
  <D, E = D>(inner: Codec<D, E>): Opt & Codec<D | undefined, E | undefined>
} = <D, E = D>(inner: Codec<D, E>) => {
  const c: Codec<D | undefined, E | undefined> & Opt = {
    optional: true,
    e: (w, v) => (typeof v === 'undefined' ? _u8.e(w, 0) : (_u8.e(w, 1), inner.e(w, v))),
    d: (r) => (_u8.d(r) === 0 ? undefined : inner.d(r)),
  }
  return c as any
}

export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => ({
  e: (w, v) => (v === null ? _u8.e(w, 0) : (_u8.e(w, 1), inner.e(w, v))),
  d: (r) => (_u8.d(r) === 0 ? null : inner.d(r)!),
})

// ---------------- Composite codecs ----------------

export type StructShape<S extends StructFields = StructFields> = Shape<'struct', S>
export type StructCodec<S extends StructFields> = ShapeCodec<'struct', S, StructDecoded<S>, StructEncodable<S>>
export type StructSizedCodec<S extends SizedFields> = ShapeSized<'struct', S, StructDecoded<S>, StructEncodable<S>>

export const struct: {
  <const S extends SizedFields>(shape: S): StructSizedCodec<S>
  <const S extends StructFields>(shape: S): StructCodec<S>
} = (shape: StructFields): any => {
  const keys = Object.keys(shape)
  const codecs = keys.map((k) => shape[k]!)
  const n = keys.length

  let s = 0
  let allSized = true
  for (let i = 0; i < n; i++) {
    const c = codecs[i]!
    if (!isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }

  if (allSized) {
    // Fully sized: every child has eU/dU. We pre-grow / pre-check once and
    // walk children via their unchecked variants.
    const sized = codecs as Sized<any>[]
    const eU: Sized<any>['eU'] = (w, v) => {
      for (let i = 0; i < n; i++) sized[i]!.eU(w, v[keys[i]!])
    }
    const dU: Sized<any>['dU'] = (r) => {
      const o: any = {}
      for (let i = 0; i < n; i++) o[keys[i]!] = sized[i]!.dU(r)
      return o
    }
    const out: StructSizedCodec<any> = {
      kind: 'struct',
      shape,
      s,
      eU,
      dU,
      e: (w, v) => (_gr(w, s), eU(w, v)),
      d: (r) => (_ck(r, s), dU(r)),
    }
    return out
  }

  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
  }
  const d: Decoder<any>['d'] = (r) => {
    const o: any = {}
    for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
    return o
  }
  const dc: StructCodec<any> = { kind: 'struct', shape, e, d }
  return dc
}

export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', SeqShape<S>>
export type ListCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<'list', SeqShape<S>, Decoded<S>[], Encodable<S>[]>

export const list = <S extends Codec<any>>(item: S, p?: { length?: Codec<number> }): ListCodec<S> => {
  const len = p?.length ?? varint()
  if (isSized(item)) {
    // Sized item: pre-grow / pre-check the whole payload once, then drive the
    // loop via the item's unchecked eU/dU.
    const sItem = item as Sized<any>
    const is = sItem.s
    return {
      kind: 'list',
      shape: { item, len },
      e: (w, v) => {
        len.e(w, v.length)
        const total = v.length * is
        if (total > 0) _gr(w, total)
        for (let i = 0; i < v.length; i++) sItem.eU(w, v[i]!)
      },
      d: (r) => {
        const ln = len.d(r)
        const total = ln * is
        if (total > 0) _ck(r, total)
        const out = new Array(ln)
        for (let i = 0; i < ln; i++) out[i] = sItem.dU(r)
        return out
      },
    }
  }
  return {
    kind: 'list',
    shape: { item, len },
    e: (w, v) => {
      len.e(w, v.length)
      for (let i = 0; i < v.length; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      const out = new Array(len.d(r))
      for (let i = 0; i < out.length; i++) out[i] = item.d(r)
      return out
    },
  }
}

export type ArrayShape<L extends number = number, S extends Sized<any> = Sized<any>> = Shape<
  'array',
  { item: S; size: L }
>
export type ArrayCodec<L extends number = number, S extends Sized<any> = Sized<any>> = ShapeSized<
  'array',
  { item: S; size: L },
  Decoded<S>[] & { length: L },
  Encodable<S>[] & { length: L }
>

export const array = <L extends number, S extends Sized<any, any>>(size: L, item: S): ArrayCodec<L, S> => {
  const total = size * item.s
  const eU: Sized<any[]>['eU'] = (w, v) => {
    for (let i = 0; i < size; i++) item.eU(w, v[i]!)
  }
  const dU: Sized<any[]>['dU'] = (r) => {
    const out = new Array(size)
    for (let i = 0; i < size; i++) out[i] = item.dU(r)
    return out as any
  }
  return {
    kind: 'array',
    shape: { item, size },
    s: total,
    eU,
    dU,
    e: (w, v) => (_gr(w, total), eU(w, v)),
    d: (r) => (_ck(r, total), dU(r)),
  }
}

export const intersect: {
  <const A extends StructShape<SizedFields>, const B extends StructShape<SizedFields>>(
    a: A,
    b: B,
  ): StructSizedCodec<Compute<A['shape'] & B['shape']>>
  <const A extends StructShape<StructFields>, const B extends StructShape<StructFields>>(
    a: A,
    b: B,
  ): StructCodec<Compute<A['shape'] & B['shape']>>
} = (a: StructShape<any>, b: StructShape<any>): any => struct({ ...a.shape, ...b.shape })

export const partial = <S extends StructFields>(str: StructShape<S>): StructCodec<{ [K in keyof S]: Opt & S[K] }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([k, v]) => [k, optional(v)]))) as any

export type TupleShape<T extends Codec<any>[] = Codec<any>[]> = Shape<'tuple', T>
export type TupleCodec<T extends Codec<any>[]> = ShapeCodec<
  'tuple',
  T,
  { [K in keyof T]: Decoded<T[K]> },
  { [K in keyof T]: Encodable<T[K]> }
>
export type TupleSizedCodec<T extends Sized<any>[]> = ShapeSized<
  'tuple',
  T,
  { [K in keyof T]: Decoded<T[K]> },
  { [K in keyof T]: Encodable<T[K]> }
>

export const tuple: {
  <const T extends Sized<any, any>[]>(...shape: T): TupleSizedCodec<T>
  <const T extends Codec<any>[]>(...shape: T): TupleCodec<T>
} = (...shape: Codec<any>[]): any => {
  const n = shape.length
  let s = 0
  let allSized = true
  for (const c of shape) {
    if (!isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }
  if (allSized) {
    const sized = shape as Sized<any>[]
    const eU: Sized<any[]>['eU'] = (w, v) => {
      for (let i = 0; i < n; i++) sized[i]!.eU(w, v[i])
    }
    const dU: Sized<any[]>['dU'] = (r) => {
      const out: any = new Array(n)
      for (let i = 0; i < n; i++) out[i] = sized[i]!.dU(r)
      return out
    }
    return {
      kind: 'tuple',
      shape: sized,
      s,
      eU,
      dU,
      e: (w, v) => (_gr(w, s), eU(w, v)),
      d: (r) => (_ck(r, s), dU(r)),
    } as TupleSizedCodec<any>
  }
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
  }
  const d: Decoder<any>['d'] = (r) => {
    const out: any = new Array(n)
    for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
    return out
  }
  return { kind: 'tuple', shape, e, d } as TupleCodec<any>
}

type DiscriminatedStruct<T extends string> = StructShape<{ [K in T]: Literal<any> }>
export type TaggedCodec<T extends string, S extends DiscriminatedStruct<T>[]> = ShapeCodec<
  'tagged',
  { tag: Codec<number>; shape: S },
  { [K in keyof S]: Decoded<S[K]> }[number],
  { [K in keyof S]: Encodable<S[K]> }[number]
>

export const tagged = <T extends string, const S extends DiscriminatedStruct<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: Codec<number> },
): TaggedCodec<T, S> => {
  const tc = p?.tag ?? _u8
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  return {
    kind: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => (shape[tc.d(r)] as any).d(r),
  }
}

export type MapShape<K extends Codec<any>, V extends Codec<any>> = Shape<'map', { key: K; value: V }>
export type MapCodec<K extends Codec<any>, V extends Codec<any>> = ShapeCodec<
  'map',
  { key: K; value: V },
  Map<Decoded<K>, Decoded<V>>,
  Map<Encodable<K>, Encodable<V>>
>

export const map = <K extends Codec<any>, V extends Codec<any>>(key: K, value: V, p?: LenOpt): MapCodec<K, V> => {
  const length = p?.length ?? varint()
  return {
    kind: 'map',
    shape: { key, value },
    e: (w, v) => {
      length.e(w, v.size)
      for (const [k, val] of v) {
        key.e(w, k as any)
        value.e(w, val as any)
      }
    },
    d: (r) => {
      const len = length.d(r)
      const out = new Map<any, any>()
      for (let i = 0; i < len; i++) out.set(key.d(r), value.d(r))
      return out
    },
  }
}

export type SetShape<S extends Codec<any> = Codec<any>> = Shape<'set', SeqShape<S>>
export type SetCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<
  'set',
  SeqShape<S>,
  Set<Decoded<S>>,
  Set<Encodable<S>>
>

export const set = <S extends Codec<any>>(item: S, p?: LenOpt): SetCodec<S> => {
  const lc = p?.length ?? varint()
  return {
    kind: 'set',
    shape: { item, len: lc },
    e: (w, v) => {
      lc.e(w, v.size)
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const len = lc.d(r)
      const out = new Set<any>()
      for (let i = 0; i < len; i++) out.add(item.d(r) as any)
      return out
    },
  }
}

export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
  let inner: Codec<D, E> | undefined
  const get = () => (inner ??= fn())
  return {
    e: (w, v) => get().e(w, v),
    d: (r) => get().d(r) as D,
  }
}

export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any
