import * as L from '../lib/index.js'
import type { LenOpt } from './string.js'

export type PaddedShape<C extends L.Codec<any, any> = L.Codec<any, any>> = L.Shape<'padded', { inner: C }>
export type PaddedCodec<D = any, E = D, N extends number = number> = L.Sized<D, E, N> & PaddedShape<L.Codec<D, E>>

export type FramedShape<C extends L.Codec<any, any> = L.Codec<any, any>> = L.Shape<
  'framed',
  { inner: C; lc: L.Codec<number> }
>
export type FramedCodec<D = any, E = D> = L.Codec<D, E> & FramedShape<L.Codec<D, E>>

/** Lazy codec. */
export type Lazy<D, E = D> = L.Codec<D, E> & L.Shape<'lazy', { inner: L.Codec<D, E> }>
/** Shape descriptor for a lazy codec. */
export type LazyShape<C extends L.Codec<any, any> = L.Codec<any, any>> = L.Shape<'lazy', { inner: C }>
/** Lazy codec. */
export type LazyCodec<C extends L.Codec<any, any> = L.Codec<any, any>> = LazyShape<C> & Omit<C, 'label' | 'shape'>

/** Wraps `inner` in a fixed `size`-byte slot; throws on any length mismatch — use `padded` to zero-fill short writes. */
export const sized = <D, E, const N extends number>(
  inner: L.Codec<D, E>,
  size: N,
): L.Label<'sized', L.Sized<D, E, N>> => {
  if (size < 0 || !Number.isInteger(size))
    throw new RangeError(`sized: size must be a non-negative integer (got ${size})`)

  const innerS = L._sz(inner)
  if (innerS > size) {
    throw new RangeError(`sized: inner codec size ${innerS} exceeds slot size ${size}`)
  }

  return {
    label: 'sized',
    s: size,
    e: (w, v) => {
      const start = w.pos
      inner.e(w, v)
      const written = w.pos - start
      if (written !== size) {
        throw new RangeError(`sized: encoded ${written} bytes ≠ slot size ${size} (use padded to zero-fill)`)
      }
    },
    d: L._decodeSlice(inner, size),
  }
}

/** Zero-pads a codec to a fixed size. */
export const padded = <D, E = D, N extends number = number>(inner: L.Codec<D, E>, size: N): PaddedCodec<D, E, N> => {
  const innerS = L._sz(inner)
  if (innerS > size) throw new RangeError(`padded: inner size ${innerS} > ${size}`)
  return {
    label: 'padded',
    shape: { inner },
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

/** Length-prefixed codec; pass `{ length }` for a custom length codec. */
export const framed = <D, E = D>(inner: L.Codec<D, E>, p?: LenOpt): FramedCodec<D, E> => {
  const lc = p?.length ?? L._varint
  const innerS = L._sz(inner) // 0 if inner is dynamic; pre-check is a no-op

  const decode = (r: L.Reader) => {
    const n = lc.d(r)
    r.ensure(n)
    const savedEnd = r.end
    const frameEnd = r.pos + n
    r.end = frameEnd
    try {
      // Sized inner: own its bounds check against the frame window
      // (bare e/d skip the check; frame may be < inner.s).
      if (innerS) r.ensure(innerS)
      const v = inner.d(r)
      r.pos = frameEnd
      return v
    } finally {
      r.end = savedEnd
    }
  }

  const c: FramedCodec<D, E> = {
    label: 'framed',
    shape: { inner, lc },
    e: L._lpe(inner, lc),
    d: decode,
  }

  return c
}

export type LiteralCodec<V> = L.Label<'literal', L.Literal<V>>

/** Zero-byte codec that always decodes to `value`; useful as a tag in `tagged`. */
export const literal = <const O>(value: O): LiteralCodec<O> => ({
  label: 'literal',
  s: 0,
  e: L.noop,
  d: () => value,
  value,
})

export type ConstantShape<V = any, S extends number = number> = L.Shape<'constant', { inner: L.Sized<V, V, S> }>
export type ConstantCodec<V = any, S extends number = number> = ConstantShape<V, S> & L.Constant<V, S>

/** codec that always decodes to a fixed value. */
export const constant = <const V, const S extends number = number>(
  inner: L.Sized<V, V, S>,
  value: V,
  opts?: { eq?: (a: V, b: V) => boolean },
): ConstantCodec<V, S> => {
  const eq = opts?.eq ?? ((a, b) => a === b)
  return {
    label: 'constant',
    shape: { inner },
    s: inner.s,
    value,
    e: (w, v) => {
      if (!eq(v, value)) throw new RangeError(`constant: expected ${String(value)}, got ${String(v)}`)
      inner.e(w, value)
    },
    d: (r) => {
      const got = inner.d(r)
      if (!eq(got, value)) throw new RangeError(`constant: expected ${String(value)}, got ${String(got)}`)
      return value
    },
  }
}

/** Wraps `inner` with a 1-byte presence prefix; missing fields are encoded as 0 and decoded as `undefined`. */
export const optional: {
  <D, E = D>(inner: L.Codec<D, E>): L.Label<'optional', L.Optional & L.Codec<D | undefined, E | undefined>>
} = <D, E = D>(inner: L.Codec<D, E>) => ({
  optional: true,
  ...L._presence('optional', undefined, inner),
})

/** Wraps `inner` with a 1-byte presence prefix; `null` is encoded as 0. */
export const nullable = <D, E = D>(inner: L.Codec<D, E>): L.Label<'nullable', L.Codec<D | null, E | null>> =>
  L._presence('nullable', null, inner)

/** Lazy codec. */
export const lazy = <C extends L.Codec<any, any>>(fn: () => C): LazyCodec<C> => {
  let inner: any | undefined
  const get = () => (inner ??= fn())
  const c: LazyCodec<C> = {
    label: 'lazy',
    shape: {
      get inner() {
        return get()
      },
    },
    e: (w: L.Writer, v: any) => {
      const c = get()
      L._grow(w, L._sz(c))
      c.e(w, v)
    },
    d: (r: L.Reader) => {
      const inner = get()
      r.ensure(L._sz(inner))
      return inner.d(r)
    },
  } as any
  return c
}

// /** Length-prefixed UTF-8 codec carrying `JSON.parse`/`JSON.stringify`-able values. */
// export const json = <T>(): L.Codec<T, T> => imap(utf8(), JSON.parse, JSON.stringify) as any

// /** Bijective map over `inner`; preserves `s` but strips `label`/`shape`/`value` so lenses don't drill. */
// export const imap = <B extends L.Codec<any>, D>(
//   inner: B,
//   d: (v: L.Decoded<B>) => D,
//   e: (v: D) => NoInfer<L.Encodable<B>>,
// ): L.Compute<Omit<B, 'd' | 'e' | 'label' | 'shape' | 'value'> & L.Codec<D>> => {
//   const c: any = { e: (w: L.Writer, v: D) => inner.e(w, e(v)), d: (r: L.Reader) => d(inner.d(r)) }
//   if (L.isSized(inner)) c.s = (inner as L.Sized<any>).s
//   return c
// }

/** Returns `value` (and rewinds the reader) when `inner.d` throws. */
export const fallback = <B extends L.Codec<any>>(inner: B, value: L.Decoded<B>): B => ({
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
