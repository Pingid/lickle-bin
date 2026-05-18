import * as T from './types.js'
import * as Bin from './bin.js'

import { traceChild } from './rw.js'

/** Factory for a fixed-size scalar codec; pass type args to refine the decoded/encodable types. */
type Scalar<S extends number, V = number> = {
  (): T.Sized<V, V, S>
  <D extends V = V, E = D>(): T.Sized<D, E, S>
}
/** Like `Scalar` but accepts an endianness flag; `le=true` selects little-endian (default is big-endian). */
type ScalarEndian<S extends number, V = number> = {
  (le?: boolean): T.Sized<V, V, S>
  <D extends V = V, E = D>(le?: boolean): T.Sized<D, E, S>
}

/** 1-byte boolean */
export const bool: Scalar<1, boolean> = (): T.Sized<boolean, boolean, 1> => Bin._bool as any

/** 1-byte unsigned integer */
export const u8: Scalar<1, number> = (): T.Sized<number, number, 1> => Bin._u8c as any

/** 1-byte signed integer */
export const i8: Scalar<1, number> = (): T.Sized<number, number, 1> => Bin._i8c as any

/** 2-byte unsigned integer */
export const u16: ScalarEndian<2, number> = (le?: boolean): T.Sized<number, number, 2> =>
  (le ? Bin._u16Le : Bin._u16Be) as any

/** 2-byte signed integer */
export const i16: ScalarEndian<2, number> = (le?: boolean): T.Sized<number, number, 2> =>
  (le ? Bin._i16Le : Bin._i16Be) as any

/** 4-byte unsigned integer */
export const u32: ScalarEndian<4, number> = (le?: boolean): T.Sized<number, number, 4> =>
  (le ? Bin._u32Le : Bin._u32Be) as any

/** 4-byte signed integer */
export const i32: ScalarEndian<4, number> = (le?: boolean): T.Sized<number, number, 4> =>
  (le ? Bin._i32Le : Bin._i32Be) as any

/** 4-byte float */
export const f32: ScalarEndian<4, number> = (le?: boolean): T.Sized<number, number, 4> =>
  (le ? Bin._f32Le : Bin._f32Be) as any

/** 8-byte signed integer */
export const i64: ScalarEndian<8, bigint> = (le?: boolean): T.Sized<bigint, bigint, 8> =>
  le ? Bin._bi64Le : Bin._bi64Be

/** 8-byte unsigned integer */
export const u64: ScalarEndian<8, bigint> = (le?: boolean): T.Sized<bigint, bigint, 8> =>
  (le ? Bin._bu64Le : Bin._bu64Be) as any

/** 8-byte float */
export const f64: ScalarEndian<8, number> = (le?: boolean): T.Sized<number, number, 8> =>
  (le ? Bin._f64Le : Bin._f64Be) as any

/** LEB128, 1–5 bytes */
export const varint = (): T.Codec<number> => Bin._varint

/** Wraps `inner` in a fixed `size`-byte slot; throws on any length mismatch — use `padded` to zero-fill short writes. */
export const sized = <D, E, const N extends number>(inner: T.Codec<D, E>, size: N): T.Sized<D, E, N> => {
  if (size < 0 || !Number.isInteger(size))
    throw new RangeError(`sized: size must be a non-negative integer (got ${size})`)
  const innerS = Bin._sz(inner)
  if (innerS > size) {
    throw new RangeError(`sized: inner codec size ${innerS} exceeds slot size ${size}`)
  }
  return {
    s: size,
    e: (w, v) => {
      const start = w.pos
      inner.e(w, v)
      const written = w.pos - start
      if (written !== size) {
        throw new RangeError(`sized: encoded ${written} bytes ≠ slot size ${size} (use padded to zero-fill)`)
      }
    },
    d: (r) => {
      const start = r.pos
      const savedEnd = r.end
      r.end = start + size
      try {
        const v = inner.d(r)
        r.pos = start + size
        return v
      } finally {
        r.end = savedEnd
      }
    },
  }
}

/** Zero-pads a codec to a fixed size. */
export const padded = <D, E>(inner: T.Codec<D, E>, size: number): T.Sized<D, E, number> => {
  const innerS = Bin._sz(inner)
  if (innerS > size) throw new RangeError(`padded: inner size ${innerS} > ${size}`)
  return {
    s: size,
    e: (w, v) => {
      const start = w.pos
      inner.e(w, v)
      const written = w.pos - start
      if (written > size) throw new RangeError(`padded: encoded ${written} > ${size}`)
      if (written < size) {
        w.buf.fill(0, w.pos, start + size)
        w.pos = start + size
      }
    },
    d: (r) => {
      const start = r.pos
      const savedEnd = r.end
      r.end = start + size
      try {
        const v = inner.d(r)
        r.pos = start + size
        return v
      } finally {
        r.end = savedEnd
      }
    },
  }
}

/** Option carrying a custom length-prefix codec (defaults to `varint`). */
export type LenOpt = { length?: T.Codec<number> }

/** Length-prefixed codec; pass `{ length }` for a custom length codec. */
export const framed = <D, E>(inner: T.Codec<D, E>, p?: LenOpt): T.Codec<D, E> => {
  const lc = p?.length ?? varint()
  const innerS = Bin._sz(inner)
  const lcSized = Bin.isSized(lc)
  const lcS = lcSized ? (lc as T.Sized<number, number, number>).s : 0
  const maxLen = lcSized ? lcS : 5
  const lenCap = Bin._lenMax(lc)

  const decode = (r: T.Reader) => {
    const n = lc.d(r)
    r.expected(n)
    const savedEnd = r.end,
      frameEnd = r.pos + n
    r.end = frameEnd
    try {
      const v = inner.d(r)
      r.pos = frameEnd
      return v
    } finally {
      r.end = savedEnd
    }
  }

  if (innerS > 0) {
    return {
      e: (w, v) => {
        if (innerS > lenCap) throw new RangeError(`framed: payload length ${innerS} exceeds length codec max ${lenCap}`)
        if (lcSized) Bin._grow(w, lcS)
        lc.e(w, innerS)
        Bin._grow(w, innerS)
        inner.e(w, v)
      },
      d: decode,
    }
  }

  // Dynamic inner: reserve a worst-case prefix gap, encode the payload, write the
  // real length, and slide the payload tight if the prefix turned out shorter.
  return {
    e: (w, v) => {
      const start = w.pos
      w.grow(maxLen)
      const tmpStart = start + maxLen
      w.pos = tmpStart
      inner.e(w, v)
      const written = w.pos - tmpStart
      if (written > lenCap) {
        throw new RangeError(`framed: payload length ${written} exceeds length codec max ${lenCap}`)
      }
      w.pos = start
      lc.e(w, written)
      const lcBytes = w.pos - start
      if (lcBytes !== maxLen) w.buf.copyWithin(w.pos, tmpStart, tmpStart + written)
      w.pos += written
    },
    d: decode,
  }
}

const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

type TypedArrayCtor =
  | Uint8ArrayConstructor
  | Int8ArrayConstructor
  | Uint16ArrayConstructor
  | Int16ArrayConstructor
  | Uint32ArrayConstructor
  | Int32ArrayConstructor
  | Float32ArrayConstructor
  | Float64ArrayConstructor
  | BigInt64ArrayConstructor
  | BigUint64ArrayConstructor

const BPE = new Map<TypedArrayCtor, number>([
  [Uint8Array, 1],
  [Int8Array, 1],
  [Uint16Array, 2],
  [Int16Array, 2],
  [Uint32Array, 4],
  [Int32Array, 4],
  [Float32Array, 4],
  [Float64Array, 8],
  [BigInt64Array, 8],
  [BigUint64Array, 8],
])

// In-place byte swap. Cheaper than per-element DataView when host ≠ wire.
const swap = (b: Uint8Array, n: number) => {
  if (n < 2) return
  for (let i = 0; i < b.length; i += n)
    for (let j = 0, k = n - 1; j < k; j++, k--) {
      const t = b[i + j]!
      b[i + j] = b[i + k]!
      b[i + k] = t
    }
}

/**
 * Codec for a numeric `TypedArray` (e.g. `Uint16Array`); endianness defaults to little-endian.
 *
 * Unsized on the wire — decode consumes all remaining bytes in the frame. Wrap in `framed`/`sized` to delimit.
 */
export const typed = <Ctor extends TypedArrayCtor>(
  Ctor: Ctor,
  littleEndian?: boolean,
): T.GreedyCodec<InstanceType<Ctor>> => {
  const bpe = BPE.get(Ctor)!
  const le = littleEndian ?? true
  const needsSwap = HOST_LE !== le && bpe > 1
  return {
    greedy: true,
    e: (w, v) => {
      const byteLen = v.length * bpe
      Bin._grow(w, byteLen)
      w.buf.set(new Uint8Array(v.buffer, v.byteOffset, byteLen), w.pos)
      if (needsSwap) swap(w.buf.subarray(w.pos, w.pos + byteLen), bpe)
      w.pos += byteLen
    },
    d: (r) => {
      const copy = r.buf.slice(r.pos, r.end)
      if (needsSwap) swap(copy, bpe)
      r.pos = r.end
      return new Ctor(copy.buffer) as InstanceType<Ctor>
    },
  }
}

/** Raw UTF-8 string codec without a length prefix; decode consumes all remaining bytes in the frame. */
export const rawUtf8 = (): T.GreedyCodec<string> => Bin._utf8

/**
 * Length-prefixed UTF-8 string codec; defaults to a `varint` length, override via `{ length }`.
 *
 * Specialized over `framed(rawUtf8())` — `_lpUtf8` fuses the worst-case grow with `encodeInto`
 * to avoid the extra capacity check and indirect call that `_utf8.e` adds.
 */
export const utf8 = (p?: LenOpt): T.Codec<string> => Bin._lpUtf8(p?.length ?? varint())

/** UTF-8 string codec that strips trailing NUL bytes on decode; pair with `sized`/`padded` for C-style fixed slots. */
export const cstr = (): T.GreedyCodec<string> => {
  const R = /\0+$/
  return { greedy: true, e: Bin._utf8.e, d: (r) => Bin._utf8.d(r).replace(R, '') }
}

/** Zero-byte codec that always decodes to `value`; useful as a tag in `tagged`. */
export const literal = <const O>(value: O): T.Literal<O> => ({ s: 0, e: Bin.noop, d: () => value, value })

/** 1-byte sum type over a fixed set of `Literal`s (max 256). */
export const union = <const T extends readonly T.Literal<any>[]>(
  ...variants: T
): T.Sized<T[number]['value'], T[number]['value'], 1> => {
  if (variants.length === 0) throw new RangeError('union: at least one variant required')
  if (variants.length > 256) {
    throw new RangeError(`union: max 256 variants (got ${variants.length}); use b.tagged for larger sums`)
  }
  const idx = new Map<unknown, number>(variants.map((v, i) => [v.value, i]))
  if (idx.size !== variants.length) throw new RangeError('union: duplicate literal values')
  return {
    s: 1,
    e: (w, v) => {
      const i = idx.get(v)
      if (i === undefined) throw new RangeError(`union: ${JSON.stringify(v)} is not a member`)
      Bin._wu8(w, i)
    },
    d: (r) => {
      const i = Bin.ru8(r)
      const variant = variants[i]
      if (variant === undefined) {
        throw new RangeError(`union: tag index ${i} out of bounds [0, ${variants.length})`)
      }
      return variant.value
    },
  }
}

/** Validates that the decoded byte is one of the allowed values; encodes as-is. */
export const flag = <const T extends readonly number[]>(
  values: T,
  index: T.Sized<number, number, any> = u8(),
): T.Sized<T[number], T[number], any> => {
  const allowed = new Set(values)
  return {
    s: index.s,
    e: (w, v) => {
      if (!allowed.has(v)) throw new RangeError(`flag: ${v} not in [${[...values].join(', ')}]`)
      index.e(w, v)
    },
    d: (r) => {
      const v = index.d(r) as T[number]
      if (!allowed.has(v)) throw new RangeError(`flag: read ${v} not in [${[...values].join(', ')}]`)
      return v
    },
  }
}

/** Wraps `inner` with a 1-byte presence prefix; missing fields are encoded as 0 and decoded as `undefined`. */
export const optional: {
  <D, E = D>(inner: T.Codec<D, E>): T.Opt & T.Codec<D | undefined, E | undefined>
} = <D, E = D>(inner: T.Codec<D, E>) => {
  const c: any = { optional: true }
  const ins = Bin._sz(inner)
  if (ins > 0) {
    c.e = (w: T.Writer, v: D | undefined) => {
      if (typeof v === 'undefined') return Bin._wu8(w, 0)
      Bin._wPresent(w, ins)
      inner.e(w, v as E)
    }
    c.d = (r: T.Reader) => {
      if (Bin.ru8(r) === 0) return undefined
      r.expected(ins)
      return inner.d(r)
    }
  } else {
    c.e = (w: T.Writer, v: D | undefined) =>
      typeof v === 'undefined' ? Bin._wu8(w, 0) : (Bin._wu8(w, 1), inner.e(w, v as E))
    c.d = (r: T.Reader) => (Bin.ru8(r) === 0 ? undefined : inner.d(r))
  }
  return c
}

/** Wraps `inner` with a 1-byte presence prefix; `null` is encoded as 0. */
export const nullable = <D, E = D>(inner: T.Codec<D, E>): T.Codec<D | null, E | null> => {
  const c: any = {}
  const ins = Bin._sz(inner)
  if (ins > 0) {
    c.e = (w: T.Writer, v: D | E | null) => {
      if (v === null) return Bin._wu8(w, 0)
      Bin._wPresent(w, ins)
      inner.e(w, v as E)
    }
    c.d = (r: T.Reader) => {
      if (Bin.ru8(r) === 0) return null
      r.expected(ins)
      return inner.d(r)
    }
  } else {
    c.e = (w: T.Writer, v: D | E | null) => (v === null ? Bin._wu8(w, 0) : (Bin._wu8(w, 1), inner.e(w, v as E)))
    c.d = (r: T.Reader) => (Bin.ru8(r) === 0 ? null : inner.d(r))
  }
  return c
}

// ---------------- Struct codecs ----------------
type Compute<T> = { [K in keyof T]: T[K] } & {}
type StructFields = Record<string, T.Codec<any>>
type SizedFields = Record<string, T.Sized<any>>
type StructDecoded<S> = Compute<
  { -readonly [K in keyof S as S[K] extends T.Opt ? K : never]?: T.Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends T.Opt ? never : K]: T.Decoded<S[K]>
  }
>
type StructEncodable<S> = Compute<
  { -readonly [K in keyof S as S[K] extends T.Opt ? K : never]?: T.Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends T.Opt ? never : K]: T.Encodable<S[K]>
  }
>

/** Convenience alias for a struct codec exposing its field map via `Shape<'struct', …>`. */
export type Struct<S> = T.Codec<S, S> & T.Shape<'struct', { [K in keyof S]: T.Codec<S[K]> }>
/** Shape descriptor for a struct codec; carries the field map. */
export type StructShape<S extends StructFields = StructFields> = T.Shape<'struct', S>
/** Struct codec with at least one dynamic-size field. */
export type StructCodec<S extends StructFields> = StructShape<S> & T.Codec<StructDecoded<S>, StructEncodable<S>>
/** Struct codec where every field is sized; itself has a static `s`. */
export type StructSizedCodec<S extends SizedFields> = StructShape<S> & T.Sized<StructDecoded<S>, StructEncodable<S>>

/** Encodes fields in declaration order; result is sized when every field is sized. */
export const struct: {
  <const S extends SizedFields>(shape: S & { [K in keyof S]: T.Composable<S[K]> }): StructSizedCodec<S>
  <const S extends StructFields>(shape: S & { [K in keyof S]: T.Composable<S[K]> }): StructCodec<S>
} = (shape: StructFields): any => {
  const keys = Object.keys(shape)
  const codecs = keys.map((k) => shape[k]!)
  const n = keys.length

  let s = 0
  let allSized = true
  for (let i = 0; i < n; i++) {
    const c = codecs[i]!
    if (!Bin.isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }

  const sizes: number[] = codecs.map(Bin._sz) // static size of each field (0 if dynamic)

  if (allSized) {
    // Fully sized: pre-grow / pre-check once, then call children's bare e/d.
    const e: T.Encoder<any>['e'] = (w, v) => {
      Bin._grow(w, s)
      for (let i = 0; i < n; i++) codecs[i]!.e(w, v[keys[i]!])
    }
    const d: T.Decoder<any>['d'] = (r) => {
      const t = r.trace
      const o: any = {}
      if (!t) {
        r.expected(s)
        for (let i = 0; i < n; i++) o[keys[i]!] = codecs[i]!.d(r)
      } else {
        for (let i = 0; i < n; i++) o[keys[i]!] = traceChild(r, t, codecs[i]!, keys[i]!)
      }
      return o
    }
    return { kind: 'struct', shape, s, e, d } as StructSizedCodec<any>
  }

  // Mixed: `cs &&` short-circuit avoids a function call for dynamic fields.
  const e: T.Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) Bin._grow(w, cs)
      codecs[i]!.e(w, v[keys[i]!])
    }
  }
  const d: T.Decoder<any>['d'] = (r) => {
    const t = r.trace
    const o: any = {}
    if (!t) {
      for (let i = 0; i < n; i++) {
        const cs = sizes[i]!
        if (cs) r.expected(cs)
        o[keys[i]!] = codecs[i]!.d(r)
      }
    } else {
      for (let i = 0; i < n; i++) o[keys[i]!] = traceChild(r, t, codecs[i]!, keys[i]!)
    }
    return o
  }
  return { kind: 'struct', shape, e, d } as StructCodec<any>
}

/** Shape descriptor for a list codec; carries the item codec and length-prefix codec. */
export type ListShape<S extends T.Codec<any> = T.Codec<any>> = T.Shape<'list', { item: S; len: T.Codec<number> }>
/** Length-prefixed array codec. */
export type ListCodec<S extends T.Codec<any> = T.Codec<any>> = ListShape<S> & T.Codec<T.Decoded<S>[], T.Encodable<S>[]>

/** Length-prefixed array of `item`; defaults to a `varint` length, override via `{ length }`. */
export const list = <S extends T.Codec<any>>(
  item: S & T.Composable<S>,
  p?: { length?: T.Codec<number> },
): ListCodec<S> => {
  const len = p?.length ?? varint()
  if (!Bin.isSized(item)) return { kind: 'list', shape: { item, len }, e: _encList(len, item), d: _decList(len, item) }
  return { kind: 'list', shape: { item, len }, e: _encListSized(len, item), d: _decListSized(len, item) }
}

const _encList = (len: T.Codec<number>, item: T.Codec<any>) => {
  const lenMax = Bin._lenMax(len)
  const lenS = Bin.isSized(len) ? (len as T.Sized<number, number, number>).s : 0
  return (w: T.Writer, v: any[]) => {
    const n = v.length
    if (n > lenMax) throw new RangeError(`length ${n} out of range [0, ${lenMax}] for length codec`)
    if (lenS) Bin._grow(w, lenS)
    len.e(w, n)
    for (let i = 0; i < n; i++) item.e(w, v[i]!)
  }
}
const _decList = (len: T.Codec<number>, item: T.Codec<any>) => (r: T.Reader) => {
  const ln = len.d(r)
  r.expected(ln) // DoS guard: bound ln by remaining bytes (≥1 byte per item; trust mode opts out)
  const out = new Array(ln)
  const t = r.trace
  if (!t) for (let i = 0; i < ln; i++) out[i] = item.d(r)
  else for (let i = 0; i < ln; i++) out[i] = traceChild(r, t, item, i)
  return out
}
const _encListSized = (len: T.Codec<number>, item: T.Sized<any>) => {
  const lenMax = Bin._lenMax(len)
  const lenS = Bin.isSized(len) ? (len as T.Sized<number, number, number>).s : 0
  const itemS = item.s
  return (w: T.Writer, v: any[]) => {
    const n = v.length
    if (n > lenMax) throw new RangeError(`length ${n} out of range [0, ${lenMax}] for length codec`)
    if (lenS) Bin._grow(w, lenS)
    len.e(w, n)
    Bin._grow(w, n * itemS)
    for (let i = 0; i < n; i++) item.e(w, v[i]!)
  }
}
const _decListSized = (len: T.Codec<number>, item: T.Sized<any>) => (r: T.Reader) => {
  const ln = len.d(r)
  const t = r.trace
  if (!t) {
    r.expected(ln * (item.s || 1)) // tight bound + DoS guard (1 byte floor for zero-byte items)
    const out = new Array(ln)
    for (let i = 0; i < ln; i++) out[i] = item.d(r)
    return out
  }
  r.expected(ln) // DoS guard only; per-child bounds happen in traceChild
  const out = new Array(ln)
  for (let i = 0; i < ln; i++) out[i] = traceChild(r, t, item, i)
  return out
}

/** Shape descriptor for a fixed-length array codec. */
export type ArrayShape<L extends number = number, S extends T.Sized<any> = T.Sized<any>> = T.Shape<
  'array',
  { item: S; size: L }
>
/** Fixed-length array codec; sized because both `size` and `item` are static. */
export type ArrayCodec<L extends number = number, S extends T.Sized<any> = T.Sized<any>> = ArrayShape<L, S> &
  T.Sized<T.Decoded<S>[] & { length: L }, T.Encodable<S>[] & { length: L }>

/** Fixed-length array of `size` items; no length prefix on the wire. */
export const array = <S extends T.Sized<any, any>, L extends number>(item: S, size: L): ArrayCodec<L, S> => {
  const total = size * item.s
  return {
    kind: 'array',
    shape: { item, size },
    s: total,
    e: (w, v) => {
      Bin._grow(w, total)
      for (let i = 0; i < size; i++) item.e(w, v[i]!)
    },
    d: (r) => {
      const t = r.trace
      const out = new Array(size)
      if (!t) {
        r.expected(total)
        for (let i = 0; i < size; i++) out[i] = item.d(r)
      } else {
        for (let i = 0; i < size; i++) out[i] = traceChild(r, t, item, i)
      }
      return out as any
    },
  }
}

/** Merge two struct shapes; `b`'s fields win on overlap (both at the type level and on the wire). */
export const intersect: {
  <const A extends StructShape<SizedFields>, const B extends StructShape<SizedFields>>(
    a: A,
    b: B,
  ): StructSizedCodec<Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
  <const A extends StructShape<StructFields>, const B extends StructShape<StructFields>>(
    a: A,
    b: B,
  ): StructCodec<Compute<Omit<A['shape'], keyof B['shape']> & B['shape']>>
} = (a: StructShape<any>, b: StructShape<any>): any => struct({ ...a.shape, ...b.shape })

/** Wraps every field of a struct in `optional`; all keys become optional on the decoded type. */
export const partial = <S extends StructFields>(str: StructShape<S>): StructCodec<{ [K in keyof S]: T.Opt & S[K] }> =>
  struct(Object.fromEntries(Object.entries(str.shape).map(([k, v]) => [k, optional(v)]))) as any

/** Shape descriptor for a tuple codec; carries the positional element codecs. */
export type TupleShape<T extends T.Codec<any>[] = T.Codec<any>[]> = T.Shape<'tuple', T>
/** Positional tuple codec; produces a fixed-length array. */
export type TupleCodec<T extends T.Codec<any>[]> = TupleShape<T> &
  T.Codec<{ [K in keyof T]: T.Decoded<T[K]> }, { [K in keyof T]: T.Encodable<T[K]> }>
/** Tuple codec where every element is sized. */
export type TupleSizedCodec<T extends T.Sized<any>[]> = TupleShape<T> &
  T.Sized<{ [K in keyof T]: T.Decoded<T[K]> }, { [K in keyof T]: T.Encodable<T[K]> }>

/** Positional tuple of codecs; the result is sized when every element is sized. */
export const tuple: {
  <const T extends T.Sized<any, any>[]>(...shape: T & { [K in keyof T]: T.Composable<T[K]> }): TupleSizedCodec<T>
  <const T extends T.Codec<any>[]>(...shape: T & { [K in keyof T]: T.Composable<T[K]> }): TupleCodec<T>
} = (...shape: T.Codec<any>[]): any => {
  const n = shape.length
  let s = 0
  let allSized = true
  for (const c of shape) {
    if (!Bin.isSized(c)) {
      allSized = false
      break
    }
    s += c.s
  }
  const sizes = shape.map(Bin._sz)
  if (allSized) {
    const e: T.Encoder<any>['e'] = (w, v) => {
      Bin._grow(w, s)
      for (let i = 0; i < n; i++) shape[i]!.e(w, v[i])
    }
    const d: T.Decoder<any>['d'] = (r) => {
      const t = r.trace
      const out: any = new Array(n)
      if (!t) {
        r.expected(s)
        for (let i = 0; i < n; i++) out[i] = shape[i]!.d(r)
      } else {
        for (let i = 0; i < n; i++) out[i] = traceChild(r, t, shape[i]!, i)
      }
      return out
    }
    return { kind: 'tuple', shape, s, e, d } as TupleSizedCodec<any>
  }
  const e: T.Encoder<any>['e'] = (w, v) => {
    for (let i = 0; i < n; i++) {
      const cs = sizes[i]!
      if (cs) Bin._grow(w, cs)
      shape[i]!.e(w, v[i])
    }
  }
  const d: T.Decoder<any>['d'] = (r) => {
    const t = r.trace
    const out: any = new Array(n)
    if (!t) {
      for (let i = 0; i < n; i++) {
        const cs = sizes[i]!
        if (cs) r.expected(cs)
        out[i] = shape[i]!.d(r)
      }
    } else {
      for (let i = 0; i < n; i++) out[i] = traceChild(r, t, shape[i]!, i)
    }
    return out
  }
  return { kind: 'tuple', shape, e, d } as TupleCodec<any>
}

type Disc<T extends string> = StructShape<{ [K in T]: T.Literal<any> }>
/** Shape descriptor for a tagged-union codec; carries the variant tag codec and variants. */
export type TaggedShape<T extends string, S extends Disc<T>[]> = T.Shape<'tagged', { tag: T.Codec<number>; shape: S }>
/** Discriminated-union codec; decodes to the union of its variants. */
export type TaggedCodec<T extends string, S extends Disc<T>[]> = TaggedShape<T, S> &
  T.Codec<{ [K in keyof S]: T.Decoded<S[K]> }[number], { [K in keyof S]: T.Encodable<S[K]> }[number]>

/** Discriminated union of structs keyed by a shared literal field; tag defaults to `uint8`. */
export const tagged = <T extends string, const S extends Disc<T>[]>(
  tag: T,
  shape: S,
  p?: { tag?: T.Codec<number> },
): TaggedCodec<T, S> => {
  const tc = p?.tag ?? u8()
  const idxm = Object.fromEntries(shape.map((s, i) => [s.shape[tag].value, i]))
  const tagVal = shape.map((s) => s.shape[tag].value as string | number) // path segment in trace mode
  const tcS = Bin._sz(tc) // 0 if tag codec is dynamic; _grow / expected become no-ops
  return {
    kind: 'tagged',
    shape: { tag: tc, shape },
    e: (w, v) => {
      const idx = idxm[(v as any)[tag]]
      Bin._grow(w, tcS)
      tc.e(w, idx)
      ;(shape[idx] as any).e(w, v)
    },
    d: (r) => {
      r.expected(tcS) // tag byte; tcS=0 if dynamic tag → no-op
      const idx = tc.d(r)
      const t = r.trace
      return t ? traceChild(r, t, shape[idx]! as any, tagVal[idx]!) : (shape[idx] as any).d(r)
    },
  }
}

/** Shape descriptor for a `Map` codec; carries the key and value codecs. */
export type MapShape<K extends T.Codec<any>, V extends T.Codec<any>> = T.Shape<'map', { key: K; value: V }>
/** Greedy `Map` codec; decodes pairs until the surrounding frame ends. */
export type MapCodec<K extends T.Codec<any>, V extends T.Codec<any>> = MapShape<K, V> &
  T.GreedyCodec<Map<T.Decoded<K>, T.Decoded<V>>, Map<T.Encodable<K>, T.Encodable<V>>>

/** Greedy `Map<K, V>`; encodes pairs back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const map = <K extends T.Codec<any>, V extends T.Codec<any>>(key: K, value: V): MapCodec<K, V> => {
  const kSize = Bin._sz(key)
  const vSize = Bin._sz(value)
  // Bulk pre-grow is `pairSize` per pair only when *both* sides are sized.
  const bulkPair = kSize > 0 && vSize > 0 ? kSize + vSize : 0
  return {
    kind: 'map',
    shape: { key, value },
    greedy: true,
    e: (w, v) => {
      if (bulkPair) Bin._grow(w, v.size * bulkPair)
      for (const [k, val] of v) {
        if (kSize) Bin._grow(w, kSize)
        key.e(w, k as any)
        if (vSize) Bin._grow(w, vSize)
        value.e(w, val as any)
      }
    },
    d: (r) => {
      const t = r.trace
      const out = new Map<any, any>()
      if (!t) {
        while (r.pos < r.end) {
          if (kSize) r.expected(kSize)
          const k = key.d(r)
          if (vSize) r.expected(vSize)
          out.set(k, value.d(r))
        }
      } else {
        let i = 0
        while (r.pos < r.end) {
          const k = traceChild(r, t, key, i)
          out.set(k, traceChild(r, t, value, i))
          i++
        }
      }
      return out
    },
  }
}

/** Shape descriptor for a `Set` codec; carries the item codec. */
export type SetShape<S extends T.Codec<any> = T.Codec<any>> = T.Shape<'set', { item: S }>
/** Greedy `Set` codec; decodes items until the surrounding frame ends. */
export type SetCodec<S extends T.Codec<any> = T.Codec<any>> = SetShape<S> &
  T.GreedyCodec<Set<T.Decoded<S>>, Set<T.Encodable<S>>>

/** Greedy `Set<T>`; encodes items back-to-back, decodes until `r.end`. Wrap in `framed` to add a length prefix. */
export const set = <S extends T.Codec<any>>(item: S): SetCodec<S> => {
  const is = Bin._sz(item) // 0 if item is dynamic → bulk grow / check are no-ops
  return {
    kind: 'set',
    shape: { item },
    greedy: true,
    e: (w, v) => {
      if (is) Bin._grow(w, v.size * is)
      for (const it of v) item.e(w, it as any)
    },
    d: (r) => {
      const t = r.trace
      const out = new Set<any>()
      if (!t) {
        while (r.pos < r.end) {
          if (is) r.expected(is)
          out.add(item.d(r))
        }
      } else {
        let i = 0
        while (r.pos < r.end) out.add(traceChild(r, t, item, i++))
      }
      return out
    },
  }
}

/** Lazy codec. */
export type Lazy<D, E = D> = T.Codec<D, E> & T.Shape<'lazy', T.Codec<D, E>>
/** Shape descriptor for a lazy codec. */
export type LazyShape<C extends T.Codec<any, any> = T.Codec<any, any>> = T.Shape<'lazy', C>
/** Lazy codec. */
export type LazyCodec<C extends T.Codec<any, any> = T.Codec<any, any>> = LazyShape<C> & Omit<C, 'kind' | 'shape'>

/** Lazy codec. */
export const lazy = <C extends T.Codec<any, any>>(fn: () => C): LazyCodec<C> => {
  let inner: C | undefined
  const get = () => (inner ??= fn())
  return {
    kind: 'lazy',
    get shape() {
      return get() as any
    },
    e: (w: T.Writer, v: T.Encodable<C>) => {
      const c = get()
      Bin._grow(w, Bin._sz(c))
      c.e(w, v)
    },
    d: (r: T.Reader) => {
      const c = get()
      r.expected(Bin._sz(c))
      return c.d(r) as T.Decoded<C>
    },
  } as any
}

/** Length-prefixed UTF-8 codec carrying `JSON.parse`/`JSON.stringify`-able values. */
export const json = <T>(): T.Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any

/** Bijective map over `inner`; preserves `s` but strips `kind`/`shape`/`value` so lenses don't drill. */
export const imap = <B extends T.Codec<any>, D>(
  inner: B,
  d: (v: T.Decoded<B>) => D,
  e: (v: D) => NoInfer<T.Encodable<B>>,
): Compute<Omit<B, 'd' | 'e' | 'kind' | 'shape' | 'value'> & T.Codec<D>> => {
  const c: any = { e: (w: T.Writer, v: D) => inner.e(w, e(v)), d: (r: T.Reader) => d(inner.d(r)) }
  if (Bin.isSized(inner)) c.s = (inner as T.Sized<any>).s
  return c
}

/** Returns `value` (and rewinds the reader) when `inner.d` throws. */
export const fallback = <B extends T.Codec<any>>(inner: B, value: T.Decoded<B>): B => ({
  ...inner,
  d: (r) => {
    const pos = r.pos
    const depth = r.trace ? r.trace.path.length : 0
    try {
      return inner.d(r)
    } catch {
      r.pos = pos
      if (r.trace) r.trace.path.length = depth
      return value
    }
  },
})
