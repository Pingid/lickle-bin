/** Writes bytes to a buffer, returning the number of bytes written. */
export type Writer = {
  write: (size: number, fn: (dv: DataView, offset: number) => void) => number
  ctx?: (c: string | number) => Writer
}

/** Reads bytes from a buffer. */
export type Reader = {
  pos: number
  ctx?: (c: string | number) => Reader
  read: <R>(size: number, fn: (dv: DataView, offset: number, end: number) => R) => R
}

/** Encodes a value, returning the number of bytes written. */
export type Encoder<E> = { e: (writer: Writer, value: E) => number }
/** Decodes a value. */
export type Decoder<D> = { d: (reader: Reader) => D }

/** Combined encoder/decoder. */
export type Codec<D, E = D> = Decoder<D> & Encoder<E>

/** Codec with fixed byte size. */
export type Sized<S extends number, D, E = D> = Codec<D, E> & { s: S }
/** Codec with schema metadata and fixed byte size. */
export type FixedShape<S, D, E = D> = Sized<number, D, E> & { shape: S }
/** Codec with schema metadata and dynamic byte size. */
export type DynamicShape<S, D, E = D> = Codec<D, E> & { shape: S }
/** Codec for a literal value that is not stored in the buffer. */
export type Literal<V> = Sized<0, V> & { value: V }
/** Codec for optional values. */
export type Opt<D, E = D> = Codec<D, E> & { optional: true }

/** Extracts codec's decoded type. */
export type Decoded<T> = T extends Codec<infer D, any> ? D : never
/** Extracts codec's encodable type. */
export type Encodable<T> = T extends Codec<any, infer E> ? E : never

// helper types
type Compute<T> = { [K in keyof T]: T[K] } & {}

export const isSized = <D, E = D>(c: Sized<number, D, E> | Codec<D, E>): c is Sized<number, D, E> => 's' in c

/** Wraps an inner codec with a pair of mapping functions */
export const imap = <B extends Codec<any>, D>(
  inner: B,
  d: (v: Decoded<B>) => D,
  e: (v: D) => NoInfer<Encodable<B>>,
): Compute<Omit<B, 'd' | 'e'> & Codec<D>> => ({ ...inner, e: (w, v) => inner.e(w, e(v)), d: (r) => d(inner.d(r)) })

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

/** Creates a codec for an 8-bit unsigned integer. */
export const uint8: {
  (): Sized<1, number>
  <const O extends number = number>(): Sized<1, O>
} = (): Sized<1, number> => ({
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setUint8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getUint8(o)),
})

/** Creates a codec for an 8-bit signed integer. */
export const int8: {
  (): Sized<1, number>
  <const O extends number = number>(): Sized<1, O>
} = (): Sized<1, number> => ({
  s: 1,
  e: (w, v) => w.write(1, (dv, o) => dv.setInt8(o, v)),
  d: (r) => r.read(1, (dv, o) => dv.getInt8(o)),
})

/** Creates a codec for a 16-bit unsigned integer. */
export const uint16: {
  (le?: boolean): Sized<2, number>
  <const O extends number = number>(le?: boolean): Sized<2, O>
} = (le?: boolean): Sized<2, number> => ({
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setUint16(o, v, le)),
  d: (r) => r.read(2, (dv, o) => dv.getUint16(o, le)),
})

/** Creates a codec for a 16-bit signed integer. */
export const int16: {
  (le?: boolean): Sized<2, number>
  <const O extends number = number>(le?: boolean): Sized<2, O>
} = (le?: boolean): Sized<2, number> => ({
  s: 2,
  e: (w, v) => w.write(2, (dv, o) => dv.setInt16(o, v, le)),
  d: (r) => r.read(2, (dv, o) => dv.getInt16(o, le)),
})

/** Creates a codec for a 32-bit unsigned integer. */
export const uint32: {
  (le?: boolean): Sized<4, number>
  <const O extends number = number>(le?: boolean): Sized<4, O>
} = (le?: boolean): Sized<4, number> => ({
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setUint32(o, v, le)),
  d: (r) => r.read(4, (dv, o) => dv.getUint32(o, le)),
})

/** Creates a codec for a 32-bit signed integer. */
export const int32: {
  (le?: boolean): Sized<4, number>
  <const O extends number = number>(le?: boolean): Sized<4, O>
} = (le?: boolean): Sized<4, number> => ({
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setInt32(o, v, le)),
  d: (r) => r.read(4, (dv, o) => dv.getInt32(o, le)),
})

/** Creates a codec for a 32-bit float. */
export const float32: {
  (le?: boolean): Sized<4, number>
  <const O extends number = number>(le?: boolean): Sized<4, O>
} = (le?: boolean): Sized<4, number> => ({
  s: 4,
  e: (w, v) => w.write(4, (dv, o) => dv.setFloat32(o, v, le)),
  d: (r) => r.read(4, (dv, o) => dv.getFloat32(o, le)),
})

/** Creates a codec for a 64-bit float. */
export const float64: {
  (le?: boolean): Sized<8, number>
  <const O extends number = number>(le?: boolean): Sized<8, O>
} = (le?: boolean): Sized<8, number> => ({
  s: 8,
  e: (w, v) => w.write(8, (dv, o) => dv.setFloat64(o, v, le)),
  d: (r) => r.read(8, (dv, o) => dv.getFloat64(o, le)),
})

/** Creates a codec for a 64-bit signed BigInt. */
export const bigInt64: {
  (p?: { le?: boolean }): Sized<8, bigint>
  <const O extends bigint = bigint>(p?: { le?: boolean }): Sized<8, O>
  (p: { cast: 'number'; le?: boolean }): Sized<8, number>
  <const O extends number>(p: { cast: 'number'; le?: boolean }): Sized<8, O>
} = (p?: { cast?: 'number'; le?: boolean }): any => {
  const le = p?.le
  const c: Sized<8, bigint> = {
    s: 8,
    e: (w, v) => w.write(8, (dv, o) => dv.setBigInt64(o, v, le)),
    d: (r) => r.read(8, (dv, o) => dv.getBigInt64(o, le)),
  }
  return p?.cast === 'number' ? imap(c, Number, BigInt) : c
}

/** Creates a codec for a 64-bit unsigned BigInt. */
export const bigUint64: {
  (p?: { le?: boolean }): Sized<8, bigint>
  <const O extends bigint = bigint>(p?: { le?: boolean }): Sized<8, O>
  (p: { cast: 'number'; le?: boolean }): Sized<8, number>
  <const O extends number>(p: { cast: 'number'; le?: boolean }): Sized<8, O>
} = (p?: { cast?: 'number'; le?: boolean }): any => {
  const le = p?.le
  const c: Sized<8, bigint> = {
    s: 8,
    e: (w, v) => w.write(8, (dv, o) => dv.setBigUint64(o, v, le)),
    d: (r) => r.read(8, (dv, o) => dv.getBigUint64(o, le)),
  }
  return p?.cast === 'number' ? imap(c, Number, BigInt) : c
}

const _u8 = uint8()
const _bool: Sized<1, boolean> = { s: 1, e: (w, v) => _u8.e(w, v ? 1 : 0), d: (r) => _u8.d(r) === 1 }
/** Creates a codec for a boolean value. */
export const bool = (): Sized<1, boolean> => _bool

/** Creates a codec for a variable-length unsigned 32-bit integer (LEB128, 1-5 bytes). */
export const varint: {
  (): Codec<number>
  <const O extends number = number>(): Codec<O>
} = (): Codec<number> => ({
  e: (w, v) =>
    w.write(v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5, (dv, o) => {
      while (v >= 0x80) {
        dv.setUint8(o++, (v & 0x7f) | 0x80)
        v >>>= 7
      }
      dv.setUint8(o, v)
    }),
  d: (r) => {
    let v = 0,
      s = 0,
      b: number
    do {
      b = _u8.d(r)
      v |= (b & 0x7f) << s
      s += 7
    } while (b & 0x80)
    return v >>> 0
  },
})

/** Shared encoder/decoder */
let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
let _scratch: Uint8Array | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())
const scratch = (n: number) => {
  if (!_scratch || _scratch.length < n) _scratch = new Uint8Array(n)
  return _scratch
}
/** Returns a Uint8Array view onto a DataView's range, without copying. */
const _buf = (dv: DataView, o: number, n: number) => new Uint8Array(dv.buffer, dv.byteOffset + o, n)

const lpUtf8 = (length: Codec<number, number>): Codec<string> => ({
  e: (w, v) => {
    const maxLen = v.length * 3
    const buf = scratch(maxLen)
    const { written } = te().encodeInto(v, buf)
    return length.e(w, written) + w.write(written, (dv, o) => _buf(dv, o, written).set(buf.subarray(0, written)))
  },
  d: (r) => r.read(length.d(r), (dv, o, e) => td().decode(_buf(dv, o, e - o))),
})

/** Creates a codec for a dynamic-sized UTF-8 encoded string with max length of 2^32-1. */
export const utf8: {
  (): Codec<string>
  <const O extends string = string>(): Codec<O>
  <const N extends number = number>(p: { sized: N }): Sized<N, string>
  <const O extends string = string, N extends number = number>(p: { sized: N }): Sized<N, O>
  (p: { length: Sized<number, number> }): Codec<string>
  <const O extends string = string>(p: { length: Sized<number, number> }): Codec<O>
} = (p?: { sized?: number; length?: Sized<number, number> }) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const tp: Sized<number, string> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => _buf(dv, o, n).set(te().encode(v))),
      d: (r) =>
        r.read(n, (dv, o) =>
          td()
            .decode(_buf(dv, o, n))
            .replace(/\0+$/, ''),
        ),
    }
    return tp as any
  }
  if (p?.length) return lpUtf8(p.length)
  return lpUtf8(varint())
}

/** Creates a codec for a dynamic-sized JSON encoded string. */
export const json = <T>(): Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any

/** Builds a length-prefixed byte array codec using the provided length codec. */
const lpBytes = (length: Codec<number, number>): Codec<Uint8Array> => ({
  e: (w, v) => length.e(w, v.length) + w.write(v.length, (dv, o) => _buf(dv, o, v.length).set(v)),
  d: (r) => r.read(length.d(r), (dv, o, e) => _buf(dv, o, e - o)),
})

/** Creates a codec for a dynamic or fixed-size byte array. */
export const bytes: {
  (): Codec<Uint8Array>
  <const N extends number = number>(p: { sized: N }): Sized<N, Uint8Array>
  (p: { length: Sized<number, number> }): Codec<Uint8Array>
} = (p?: { sized?: number; length?: Sized<number, number> }) => {
  if (typeof p?.sized === 'number') {
    const n = p.sized
    const tp: Sized<number, Uint8Array> = {
      s: n,
      e: (w, v) => w.write(n, (dv, o) => _buf(dv, o, n).set(v)),
      d: (r) => r.read(n, (dv, o) => _buf(dv, o, n).slice()),
    }
    return tp as any
  }
  if (p?.length) return lpBytes(p.length)
  return lpBytes(varint())
}

/** Creates a zero-sized codec for a literal value that is not stored in the buffer. */
export const literal = <const O>(value: O): Literal<O> => ({ s: 0, e: () => 0, d: () => value, value })

/** Wraps a codec to make its value optional, prefixed by a byte indicating presence. Note null is not undefined should use nullable instead. */
export const optional = <D, E = D>(inner: Codec<D, E>): Opt<D | undefined, E | undefined> => ({
  e: (w, v) => (typeof v === 'undefined' ? _u8.e(w, 0) : _u8.e(w, 1) + inner.e(w, v)),
  d: (r) => (_u8.d(r) === 0 ? undefined : inner.d(r)),
  optional: true,
})

/** Wraps a codec to make its value nullable, prefixed by a byte indicating presence. */
export const nullable = <D, E = D>(inner: Codec<D, E>): Codec<D | null, E | null> => ({
  e: (w, v) => (v === null ? _u8.e(w, 0) : _u8.e(w, 1) + inner.e(w, v)),
  d: (r) => (_u8.d(r) === 0 ? null : inner.d(r)!),
})

// ---------------- Structural ----------------

/** Creates a dynamic-length codec for a list of items, prefixed by the list's length. */
export const list = <S extends Codec<any, any>>(
  inner: S,
  p?: { length?: Sized<number, number> },
): DynamicShape<S, Decoded<S>[], Encodable<S>[]> => {
  const lc = p?.length ?? varint()
  return {
    shape: inner,
    e: (w, v) => {
      let n = lc.e(w, v.length)
      for (const item of v) n += inner.e(w, item)
      return n
    },
    d: (r) => {
      const results = new Array(lc.d(r))
      for (let i = 0; i < results.length; i++) results[i] = inner.d(r)
      return results
    },
  }
}

/** Creates a fixed-size codec for a fixed-length array of fixed-size items, with no length prefix. */
export const array = <S extends Sized<any, any>, L extends number = number>(
  len: L,
  inner: S,
): FixedShape<S, Decoded<S>[] & { length: L }, Encodable<S>[] & { length: L }> => ({
  shape: inner,
  s: len * inner.s,
  e: (w, v) => {
    let n = 0
    for (let i = 0; i < len; i++) n += inner.e(w, v[i]!)
    return n
  },
  d: (r) => {
    const results = new Array(len)
    for (let i = 0; i < len; i++) results[i] = inner.d(r)
    return results as any
  },
})

type StructDecode<O> = Compute<
  {
    -readonly [K in keyof O as O[K] extends Opt<any> ? K : never]?: Decoded<O[K]>
  } & { -readonly [K in keyof O as O[K] extends Opt<any> ? never : K]: Decoded<O[K]> }
>
type StructEncode<O> = Compute<
  {
    -readonly [K in keyof O as O[K] extends Opt<any> ? K : never]?: Encodable<O[K]>
  } & { -readonly [K in keyof O as O[K] extends Opt<any> ? never : K]: Encodable<O[K]> }
>
/** Creates a codec for an object from a shape of codecs. */
export const struct: {
  <const T extends Record<string, Sized<number, any, any>>>(shape: T): FixedShape<T, StructDecode<T>, StructEncode<T>>
  <const T extends Record<string, Codec<any>>>(shape: T): DynamicShape<T, StructDecode<T>, StructEncode<T>>
} = (shape: Record<string, Codec<any>>): any => {
  const e: Encoder<any>['e'] = (w, v) => {
    let n = 0
    if (w.ctx) for (const k in shape) n += shape[k]!.e(w.ctx(k), v[k])
    else for (const k in shape) n += shape[k]!.e(w, v[k])
    return n
  }
  const d: Decoder<any>['d'] = (r) => {
    const o: any = {}
    if (r.ctx) for (const k in shape) o[k] = shape[k]!.d(r.ctx(k))
    else for (const k in shape) o[k] = shape[k]!.d(r)
    return o
  }

  let s = 0
  for (const k in shape) {
    if (isSized(shape[k]!)) {
      s += shape[k]!.s as number
    } else return { shape, e, d }
  }

  const bc: FixedShape<any, any, any> = { shape, s, e, d }
  return bc
}

/** Creates a codec for a partial object, where some fields may be missing. */
export const partial = <S extends Record<string, any>, D, E = D>(
  inner: FixedShape<S, D, E> | DynamicShape<S, D, E>,
): DynamicShape<{ [K in keyof S]: Opt<Encodable<S[K]>, Decoded<S[K]>> }, Partial<D>, Partial<E>> =>
  struct(Object.fromEntries(Object.entries(inner.shape).map(([key, value]) => [key, optional(value)]))) as any

type UnionToIntersection<U> = (U extends any ? (x: U) => void : never) extends (x: infer I) => void ? I : never

/** Creates a codec for the intersection of multiple struct schemas. */
export const intersection: {
  <T extends FixedShape<Record<string, Sized<number, any, any>>, any, any>[]>(
    schemas: T,
  ): FixedShape<
    Compute<UnionToIntersection<T[number]['shape']>>,
    StructDecode<Compute<UnionToIntersection<T[number]['shape']>>>,
    StructEncode<Compute<UnionToIntersection<T[number]['shape']>>>
  >
  <T extends (FixedShape<any, any, any> | DynamicShape<any, any, any>)[]>(
    schemas: T,
  ): DynamicShape<
    Compute<UnionToIntersection<T[number]['shape']>>,
    StructDecode<Compute<UnionToIntersection<T[number]['shape']>>>,
    StructEncode<Compute<UnionToIntersection<T[number]['shape']>>>
  >
} = (schemas: (FixedShape<any, any, any> | DynamicShape<any, any, any>)[]): any => {
  return struct(Object.fromEntries(schemas.map((s) => Object.entries(s.shape)).flat()) as any) as any
}

/** Creates a codec for a fixed-length array with elements of specific types. */
export const tuple: {
  <const T extends Sized<number, any, any>[]>(
    ...shape: T
  ): FixedShape<T, { [K in keyof T]: Decoded<T[K]> }, { [K in keyof T]: Encodable<T[K]> }>
  <const T extends Codec<any>[]>(
    ...shape: T
  ): DynamicShape<T, { [K in keyof T]: Decoded<T[K]> }, { [K in keyof T]: Encodable<T[K]> }>
} = (...shape: Codec<any>[]): any => {
  const e: Encoder<any>['e'] = (w, v) => {
    let n = 0
    for (let i = 0; i < shape.length; i++) n += shape[i]!.e(w, v[i])
    return n
  }
  const d: Decoder<any>['d'] = (r) => {
    const result: any = new Array(shape.length)
    for (let i = 0; i < shape.length; i++) result[i] = shape[i]!.d(r)
    return result
  }
  let s = 0
  for (const c of shape) {
    if (isSized(c)) {
      s += c.s as number
    } else return { shape, e, d }
  }
  const bc: FixedShape<any, any, any> = { shape, s, e, d }
  return bc
}

/** Creates a codec for a tagged union, prefixed by an integer indicating the variant. */
export function tagged<const T extends Record<string, Codec<any>>>(
  shape: T,
  p?: { tag?: Sized<number, number> },
): DynamicShape<T, { [K in keyof T]: [K, Decoded<T[K]>] }[keyof T], { [K in keyof T]: [K, Encodable<T[K]>] }[keyof T]> {
  const tc = p?.tag ?? _u8
  const keys = Object.keys(shape) as (keyof T)[]
  const idxm = Object.fromEntries(keys.map((k, i) => [k, i]))
  return {
    shape,
    e: (w, [k, v]) => tc.e(w, idxm[k]!) + shape[k as keyof T]!.e(w, v),
    d: (r) => {
      const i = tc.d(r)
      return [keys[i]!, shape[keys[i]!]!.d(r)]
    },
  }
}

/** Creates a codec for a discriminated union, prefixed by an integer indicating the variant. */
export const discriminated = <
  T extends string,
  S extends (FixedShape<{ [K in T]: Literal<any> }, any, any> | DynamicShape<{ [K in T]: Literal<any> }, any, any>)[],
>(
  tag: T,
  shape: S,
  p?: { tag?: Sized<number, number> },
): DynamicShape<S, Decoded<S[number]>, Encodable<S[number]>> => {
  const tc = p?.tag ?? _u8
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  return {
    shape,
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      return tc.e(w, idx) + shape[idx]!.e(w, v)
    },
    d: (r) => shape[tc.d(r)]!.d(r),
  }
}

/** Creates a codec for a `Map`, prefixed by the map's size, with separate codecs for keys and values. */
export const map = <KD, VD, KE = KD, VE = VD>(
  key: Codec<KD, KE>,
  value: Codec<VD, VE>,
  p?: { length?: Sized<number, number> },
): DynamicShape<{ key: Codec<KD, KE>; value: Codec<VD, VE> }, Map<KD, VD>, Map<KE, VE>> => {
  const length = p?.length ?? varint()
  return {
    shape: { key, value },
    e: (w, v) => {
      let n = length.e(w, v.size)
      for (const [k, val] of v) n += key.e(w, k) + value.e(w, val)
      return n
    },
    d: (r) => {
      const len = length.d(r)
      const result = new Map<KD, VD>()
      for (let i = 0; i < len; i++) result.set(key.d(r), value.d(r))
      return result
    },
  }
}

/** Creates a codec for a `Set`, prefixed by the set's size. */
export const set = <D, E = D>(
  inner: Codec<D, E>,
  p?: { length?: Sized<number, number> },
): DynamicShape<Codec<D, E>, Set<D>, Set<E>> => {
  const length = p?.length ?? varint()
  return {
    shape: inner,
    e: (w, v) => {
      let n = length.e(w, v.size)
      for (const item of v) n += inner.e(w, item)
      return n
    },
    d: (r) => {
      const len = length.d(r)
      const result = new Set<D>()
      for (let i = 0; i < len; i++) result.add(inner.d(r))
      return result
    },
  }
}

/** Defers construction of an inner codec until first use, enabling recursive (self-referential) schemas. */
export const lazy = <D, E = D>(fn: () => Codec<D, E>): Codec<D, E> => {
  let inner: Codec<D, E> | undefined
  const get = () => (inner ??= fn())
  return {
    e: (w, v) => get().e(w, v),
    d: (r) => get().d(r) as D,
  }
}

/** Creates a writer for assembling binary data. */
export const writer = (size?: number): Writer & { flush: () => Uint8Array } => {
  // Pre-sized path unchanged — already optimal.
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    const dv = new DataView(buf.buffer)
    let pos = 0
    const w: Writer & { flush: () => Uint8Array } = {
      write: (n, fn) => {
        fn(dv, pos)
        pos += n
        return n
      },
      ctx: () => w,
      flush: () => buf,
    }
    return w
  }

  // Dynamic path: one buffer, doubled on demand.
  let buf = new Uint8Array(256)
  let dv = new DataView(buf.buffer)
  let pos = 0

  const w: Writer & { flush: () => Uint8Array } = {
    write(n, fn) {
      if (pos + n > buf.length) {
        let cap = buf.length
        while (pos + n > cap) cap *= 2
        const next = new Uint8Array(cap)
        next.set(buf.subarray(0, pos))
        buf = next
        dv = new DataView(buf.buffer)
      }
      fn(dv, pos)
      pos += n
      return n
    },
    ctx: () => w,
    flush: () => buf.slice(0, pos),
  }
  return w
}

/** Creates a reader for parsing binary data from a `Uint8Array` */
export const reader = (buf: Uint8Array, offset: number = 0): Reader => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const r: Reader = {
    pos: offset,
    ctx: () => r,
    read<T>(n: number, fn: (dv: DataView, o: number, e: number) => T) {
      if (this.pos + n > dv.byteLength) throw new RangeError(`Expected ${this.pos + n} bytes, got ${dv.byteLength}`)
      const t = fn(dv, this.pos, this.pos + n)
      this.pos += n
      return t
    },
  }
  return r
}

/** Encodes a value into a `Uint8Array` using the provided codec. */
export const encode = <T>(bincode: Codec<T>, value: T, w?: Writer & { flush: () => Uint8Array }): Uint8Array => {
  const wr = w ?? writer((bincode as Sized<number, any>).s)
  bincode.e(wr, value)
  const result = wr.flush()
  return result
}

/** Encodes a value into a `Uint8Array` using the provided codec. */
export const encodeInto = <T>(bincode: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let pos = offset
  const w: Writer = {
    write: (n, fn) => {
      fn(dv, pos)
      pos += n
      return n
    },
  }
  bincode.e(w, value)
  return pos
}

/** Decodes a value from a `Uint8Array` using the provided codec. */
export const decode = <T>(bincode: Codec<T>, value: Uint8Array, offset: number = 0): [T, number] => {
  const r = reader(value, offset)
  const result = bincode.d(r)
  return [result, r.pos]
}

/** Measures the size of a value encoded by a codec. */
export const measure = <T>(bincode: Codec<T>, value: T): number => {
  if ('s' in bincode) return (bincode as Sized<number, any, any>).s
  return bincode.e({ write: (n) => n }, value)
}

/**
 * Reads a sequence of values from a reader using the provided codecs.
 *
 * @example Continue reading from the same cursor
 * ```ts
 * const r = b.reader(buf)
 * const [header] = b.read(r, b.uint32())
 * const [body]   = b.read(r, b.bytes())
 * ```
 */
export const read = <const A extends Codec<any, any>[], R extends Reader>(
  reader: R,
  ...codes: A
): { [K in keyof A]: Decoded<A[K]> } => codes.map((c) => c.d(reader)) as any

/** Writes a value to a writer using the provided codec */
export const write = <E, W extends Writer>(writer: W, codec: Encoder<E>, value: E): number => codec.e(writer, value)
