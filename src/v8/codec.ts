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
 * v8: a sized codec's `e`/`d` are bare DataView ops — they never grow / bounds-
 * check. The caller is responsible for ensuring `s` bytes of room/data before
 * dispatching. Only dynamic codecs grow/check internally.
 *
 *   - top-level `encode(sizedCodec, v)` exact-allocates `s` bytes up front.
 *   - composites (struct/list/array/tuple/bytes/utf8 of fixed) pre-grow /
 *     pre-check once, then drive children with their bare `e`/`d`.
 *   - dynamic composites (optional, nullable, tagged) pre-grow for any sized
 *     inner before delegating.
 *
 * No `eU`/`dU` duality, just `e`/`d`.
 */
export type Sized<D, E = D, S extends number = number> = Size<S> & Codec<D, E>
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
): Compute<Omit<B, 'd' | 'e'> & Codec<D>> => ({
  ...inner,
  e: (w, v) => inner.e(w, e(v)),
  d: (r) => d(inner.d(r)),
})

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

// v8: each sized scalar is just bare DataView ops. Caller has guaranteed room.

const _ck = (r: Reader, n: number) => {
  if (r.pos + n > r.end) throw new RangeError(`Expected ${r.pos + n} bytes, got ${r.end}`)
}

const _gr = (w: Writer, n: number) => {
  if (w.pos + n > w.buf.length) w.grow(n)
}

// 1-byte helpers used by *dynamic* codecs (optional, nullable, varint, …)
// where the caller can't pre-grow / pre-check for them.
const _wU8 = (w: Writer, v: number) => {
  if (w.pos + 1 > w.buf.length) w.grow(1)
  w.dv.setUint8(w.pos, v)
  w.pos += 1
}
const _rU8 = (r: Reader): number => {
  if (r.pos + 1 > r.end) throw new RangeError(`Expected ${r.pos + 1} bytes, got ${r.end}`)
  const v = r.dv.getUint8(r.pos)
  r.pos += 1
  return v
}

const _u8c: Scalar<1> = {
  s: 1,
  e: (w, v) => (w.dv.setUint8(w.pos, v), (w.pos += 1)),
  d: (r) => r.dv.getUint8((r.pos += 1) - 1),
}
const _i8c: Scalar<1> = {
  s: 1,
  e: (w, v) => (w.dv.setInt8(w.pos, v), (w.pos += 1)),
  d: (r) => r.dv.getInt8((r.pos += 1) - 1),
}
const _u16Be: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setUint16(w.pos, v, false), (w.pos += 2)),
  d: (r) => r.dv.getUint16((r.pos += 2) - 2, false),
}
const _u16Le: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setUint16(w.pos, v, true), (w.pos += 2)),
  d: (r) => r.dv.getUint16((r.pos += 2) - 2, true),
}
const _i16Be: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setInt16(w.pos, v, false), (w.pos += 2)),
  d: (r) => r.dv.getInt16((r.pos += 2) - 2, false),
}
const _i16Le: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setInt16(w.pos, v, true), (w.pos += 2)),
  d: (r) => r.dv.getInt16((r.pos += 2) - 2, true),
}
const _u32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setUint32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getUint32((r.pos += 4) - 4, false),
}
const _u32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setUint32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getUint32((r.pos += 4) - 4, true),
}
const _i32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setInt32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getInt32((r.pos += 4) - 4, false),
}
const _i32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setInt32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getInt32((r.pos += 4) - 4, true),
}
const _f32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setFloat32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getFloat32((r.pos += 4) - 4, false),
}
const _f32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setFloat32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getFloat32((r.pos += 4) - 4, true),
}
const _f64Be: Scalar<8> = {
  s: 8,
  e: (w, v) => (w.dv.setFloat64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getFloat64((r.pos += 8) - 8, false),
}
const _f64Le: Scalar<8> = {
  s: 8,
  e: (w, v) => (w.dv.setFloat64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getFloat64((r.pos += 8) - 8, true),
}
const _bi64Be: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigInt64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getBigInt64((r.pos += 8) - 8, false),
}
const _bi64Le: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigInt64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getBigInt64((r.pos += 8) - 8, true),
}
const _bu64Be: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigUint64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getBigUint64((r.pos += 8) - 8, false),
}
const _bu64Le: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigUint64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getBigUint64((r.pos += 8) - 8, true),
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
      b = _rU8(r) // dynamic — must bounds-check each byte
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
    const tp: Sized<Uint8Array, Uint8Array, number> = {
      s: n,
      e: (w, v) => (w.buf.set(v, w.pos), (w.pos += n)),
      d: (r) => {
        const v = r.buf.slice(r.pos, r.pos + n)
        r.pos += n
        return v
      },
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
    const tp: Sized<string, string, number> = {
      s: n,
      e: (w, v) => (w.buf.set(te().encode(v), w.pos), (w.pos += n)),
      d: (r) => {
        const v = td()
          .decode(r.buf.subarray(r.pos, r.pos + n))
          .replace(/\0+$/, '')
        r.pos += n
        return v
      },
    }
    return tp as any
  }
  return lpUtf8(p as LenOpt)
}

export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: () => {}, d: () => value, value })

// optional/nullable: 1-byte marker + maybe inner. Always dynamic.
// We specialise at construction so the present-branch directly does the right
// pre-grow/pre-check (or none) for the inner codec.
export const optional: {
  <D, E = D>(inner: Codec<D, E>): Opt & Codec<D | undefined, E | undefined>
} = <D, E = D>(inner: Codec<D, E>) => {
  const c: any = { optional: true }
  if (isSized(inner)) {
    const ins = (inner as Sized<any>).s
    c.e = (w: Writer, v: D | undefined) => {
      if (typeof v === 'undefined') return _wU8(w, 0)
      if (w.pos + 1 + ins > w.buf.length) w.grow(1 + ins)
      w.dv.setUint8(w.pos, 1)
      w.pos += 1
      inner.e(w, v as E)
    }
    c.d = (r: Reader) => {
      if (_rU8(r) === 0) return undefined
      if (r.pos + ins > r.end) throw new RangeError(`Expected ${r.pos + ins} bytes, got ${r.end}`)
      return inner.d(r)
    }
  } else {
    c.e = (w: Writer, v: D | undefined) =>
      typeof v === 'undefined' ? _wU8(w, 0) : (_wU8(w, 1), inner.e(w, v as E))
    c.d = (r: Reader) => (_rU8(r) === 0 ? undefined : inner.d(r))
  }
  return c
}

export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => {
  const c: any = {}
  if (isSized(inner)) {
    const ins = (inner as Sized<any>).s
    c.e = (w: Writer, v: D | E | null) => {
      if (v === null) return _wU8(w, 0)
      if (w.pos + 1 + ins > w.buf.length) w.grow(1 + ins)
      w.dv.setUint8(w.pos, 1)
      w.pos += 1
      inner.e(w, v as E)
    }
    c.d = (r: Reader) => {
      if (_rU8(r) === 0) return null
      if (r.pos + ins > r.end) throw new RangeError(`Expected ${r.pos + ins} bytes, got ${r.end}`)
      return inner.d(r)
    }
  } else {
    c.e = (w: Writer, v: D | E | null) =>
      v === null ? _wU8(w, 0) : (_wU8(w, 1), inner.e(w, v as E))
    c.d = (r: Reader) => (_rU8(r) === 0 ? null : inner.d(r))
  }
  return c
}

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
    // Fully sized: pre-grow / pre-check once, then call children's bare e/d.
    const e: Encoder<any>['e'] = (w, v) => {
      _gr(w, s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const d: Decoder<any>['d'] = (r) => {
      _ck(r, s)
      const o: any = {}
      for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
      return o
    }
    return { kind: 'struct', shape, s, e, d } as StructSizedCodec<any>
  }

  // Mixed: pre-compute each child's static size (or 0 for dynamic) so we can
  // pre-grow / pre-check before each sized child without re-running `isSized`.
  const sizes: number[] = codecs.map((c) => (isSized(c) ? (c as Sized<any>).s : 0))
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0 && w.pos + cs > w.buf.length) w.grow(cs)
      codecs[i]!.e(w, v[keys[i]!])
    }
  }
  const d: Decoder<any>['d'] = (r) => {
    const o: any = {}
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0 && r.pos + cs > r.end) throw new RangeError(`Expected ${r.pos + cs} bytes, got ${r.end}`)
      o[keys[i]!] = codecs[i]!.d(r)
    }
    return o
  }
  return { kind: 'struct', shape, e, d } as StructCodec<any>
}

export type ListShape<S extends Codec<any> = Codec<any>> = Shape<'list', SeqShape<S>>
export type ListCodec<S extends Codec<any> = Codec<any>> = ShapeCodec<'list', SeqShape<S>, Decoded<S>[], Encodable<S>[]>

export const list = <S extends Codec<any>>(item: S, p?: { length?: Codec<number> }): ListCodec<S> => {
  const len = p?.length ?? varint()
  if (isSized(item)) {
    const is = (item as Sized<any>).s
    return {
      kind: 'list',
      shape: { item, len },
      e: (w, v) => {
        len.e(w, v.length)
        const total = v.length * is
        if (total > 0) _gr(w, total)
        for (let i = 0; i < v.length; i++) item.e(w, v[i]!)
      },
      d: (r) => {
        const ln = len.d(r)
        const total = ln * is
        if (total > 0) _ck(r, total)
        const out = new Array(ln)
        for (let i = 0; i < ln; i++) out[i] = item.d(r)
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
  return {
    kind: 'array',
    shape: { item, size },
    s: total,
    e: (w, v) => {
      _gr(w, total)
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      _ck(r, total)
      const out = new Array(size)
      for (let i = 0; i < size; i++) out[i] = item.d(r)
      return out as any
    },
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
    const e: Encoder<any>['e'] = (w, v) => {
      _gr(w, s)
      for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
    }
    const d: Decoder<any>['d'] = (r) => {
      _ck(r, s)
      const out: any = new Array(n)
      for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
      return out
    }
    return { kind: 'tuple', shape, s, e, d } as TupleSizedCodec<any>
  }
  const sizes = shape.map((c) => (isSized(c) ? (c as Sized<any>).s : 0))
  const e: Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0 && w.pos + cs > w.buf.length) w.grow(cs)
      shape[i]!.e(w, v[i])
    }
  }
  const d: Decoder<any>['d'] = (r) => {
    const out: any = new Array(n)
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs > 0 && r.pos + cs > r.end) throw new RangeError(`Expected ${r.pos + cs} bytes, got ${r.end}`)
      out[i] = shape[i]!.d(r)
    }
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
  // Tag codec is typically a sized scalar; if so we must pre-grow / pre-check
  // for it (sized codecs are now bare).
  const tcSized = isSized(tc)
  const tcS = tcSized ? (tc as Sized<any>).s : 0
  return {
    kind: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      if (tcSized && w.pos + tcS > w.buf.length) w.grow(tcS)
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => {
      if (tcSized && r.pos + tcS > r.end) throw new RangeError(`Expected ${r.pos + tcS} bytes, got ${r.end}`)
      return (shape[tc.d(r)] as any).d(r)
    },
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
  const kSize = isSized(key) ? (key as Sized<any>).s : 0
  const vSize = isSized(value) ? (value as Sized<any>).s : 0
  const pairSize = kSize + vSize
  // If both key and value are sized, every pair has a fixed size so we can
  // grow / check once for the entire map payload.
  const bothSized = kSize > 0 && vSize > 0
  return {
    kind: 'map',
    shape: { key, value },
    e: (w, v) => {
      length.e(w, v.size)
      if (bothSized) {
        const total = v.size * pairSize
        if (total > 0 && w.pos + total > w.buf.length) w.grow(total)
        for (const [k, val] of v) {
          key.e(w, k as any)
          value.e(w, val as any)
        }
      } else {
        for (const [k, val] of v) {
          if (kSize > 0 && w.pos + kSize > w.buf.length) w.grow(kSize)
          key.e(w, k as any)
          if (vSize > 0 && w.pos + vSize > w.buf.length) w.grow(vSize)
          value.e(w, val as any)
        }
      }
    },
    d: (r) => {
      const len = length.d(r)
      const out = new Map<any, any>()
      if (bothSized) {
        const total = len * pairSize
        if (total > 0 && r.pos + total > r.end) throw new RangeError(`Expected ${r.pos + total} bytes, got ${r.end}`)
        for (let i = 0; i < len; i++) out.set(key.d(r), value.d(r))
      } else {
        for (let i = 0; i < len; i++) {
          if (kSize > 0 && r.pos + kSize > r.end) throw new RangeError(`Expected ${r.pos + kSize} bytes, got ${r.end}`)
          const k = key.d(r)
          if (vSize > 0 && r.pos + vSize > r.end) throw new RangeError(`Expected ${r.pos + vSize} bytes, got ${r.end}`)
          out.set(k, value.d(r))
        }
      }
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
  const itemSized = isSized(item)
  const is = itemSized ? (item as Sized<any>).s : 0
  return {
    kind: 'set',
    shape: { item, len: lc },
    e: (w, v) => {
      lc.e(w, v.size)
      if (itemSized) {
        const total = v.size * is
        if (total > 0 && w.pos + total > w.buf.length) w.grow(total)
      }
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const len = lc.d(r)
      const out = new Set<any>()
      if (itemSized) {
        const total = len * is
        if (total > 0 && r.pos + total > r.end) throw new RangeError(`Expected ${r.pos + total} bytes, got ${r.end}`)
      }
      for (let i = 0; i < len; i++) out.add(item.d(r) as any)
      return out
    },
  }
}

export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
  let inner: Codec<D, E> | undefined
  // lazy is treated as dynamic by callers (no `s`); if its resolved inner is
  // sized, lazy must pre-grow / pre-check on its behalf.
  const get = () => (inner ??= fn())
  return {
    e: (w, v) => {
      const c = get()
      if ('s' in c) {
        const s = (c as any).s as number
        if (w.pos + s > w.buf.length) w.grow(s)
      }
      c.e(w, v)
    },
    d: (r) => {
      const c = get()
      if ('s' in c) {
        const s = (c as any).s as number
        if (r.pos + s > r.end) throw new RangeError(`Expected ${r.pos + s} bytes, got ${r.end}`)
      }
      return c.d(r) as D
    },
  }
}

export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any
