import * as L from '../lib/index.ts'

export declare namespace sized {
  export type Codec<D, E, N extends number> = L.Codec.Label<'sized', L.Codec.Sized<D, E, N>>
}

/** Wraps `inner` in a fixed `size`-byte slot; throws on any length mismatch — use `padded` to zero-fill short writes. */
export const sized = <D, E, const N extends number>(inner: L.Codec.Type<D, E>, size: N): sized.Codec<D, E, N> => {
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

export declare namespace padded {
  export type Shape<C extends L.Codec.Type<any, any> = L.Codec.Type<any, any>> = L.Codec.Shape<'padded', { inner: C }>
  export type Codec<D = any, E = D, N extends number = number> = L.Codec.Sized<D, E, N> & Shape<L.Codec.Type<D, E>>
}
/** Zero-pads a codec to a fixed size. */
export const padded = <D, E = D, N extends number = number>(
  inner: L.Codec.Type<D, E>,
  size: N,
): padded.Codec<D, E, N> => {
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

export declare namespace framed {
  export type Shape<C extends L.Codec.Type<any, any> = L.Codec.Type<any, any>> = L.Codec.Shape<
    'framed',
    { inner: C; lc: L.Codec.Type<number> }
  >
  export type Codec<D = any, E = D> = L.Codec.Type<D, E> & Shape<L.Codec.Type<D, E>>
}
/** Length-prefixed codec; pass `{ length }` for a custom length codec. */
export const framed = <D, E = D>(inner: L.Codec.Type<D, E>, p?: L.LenOpt): framed.Codec<D, E> => {
  const lc = p?.length ?? L._varint
  const innerS = L._sz(inner) // 0 if inner is dynamic; pre-check is a no-op

  const decode = (r: L.Codec.Reader) => {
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

  const c: framed.Codec<D, E> = {
    label: 'framed',
    shape: { inner, lc },
    e: L._lpe(inner, lc),
    d: decode,
  }

  return c
}

export declare namespace literal {
  export type Shape<V = any> = L.Codec.Shape<'literal', { value: V }>
  export type Codec<V = any> = L.Codec.Literal<V> & Shape<V>
}

/** Zero-byte codec that always decodes to `value`; useful as a tag in `tagged`. */
export const literal = <const O>(value: O): literal.Codec<O> => ({
  label: 'literal',
  shape: { value },
  s: 0,
  e: L.noop,
  d: () => value,
  value,
})

export declare namespace constant {
  export type Shape<V = any, S extends number = number> = L.Codec.Shape<'constant', { inner: L.Codec.Sized<V, V, S> }>
  export type Codec<V = any, S extends number = number> = Shape<V, S> & L.Codec.Constant<V, S>
}

/** codec that always decodes to a fixed value. */
export const constant = <const V, const S extends number = number>(
  inner: L.Codec.Sized<V, V, S>,
  value: V,
  opts?: { eq?: (a: V, b: V) => boolean },
): constant.Codec<V, S> => {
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

export declare namespace optional {
  export type Codec<D = any, E = D> = L.Codec.Label<
    'optional',
    L.Codec.Optional & L.Codec.Type<D | undefined, E | undefined> & { inner: L.Codec.Type<D, E> }
  >
}
/** Wraps `inner` with a 1-byte presence prefix; missing fields are encoded as 0 and decoded as `undefined`. */
export const optional = <D, E = D>(inner: L.Codec.Type<D, E>): optional.Codec<D, E> => ({
  optional: true,
  inner,
  ...L._presence('optional', undefined, inner),
})

export declare namespace nullable {
  export type Codec<D = any, E = D> = L.Codec.Label<'nullable', L.Codec.Type<D | null, E | null>>
}
/** Wraps `inner` with a 1-byte presence prefix; `null` is encoded as 0. */
export const nullable = <D, E = D>(inner: L.Codec.Type<D, E>): nullable.Codec<D, E> =>
  L._presence('nullable', null, inner)

export declare namespace lazy {
  /** Shape descriptor for a lazy codec. */
  export type Shape<C extends L.Codec.Type<any, any> = L.Codec.Type<any, any>> = L.Codec.Shape<'lazy', { inner: C }>
  /** Lazy codec. */
  export type Codec<C extends L.Codec.Type<any, any> = L.Codec.Type<any, any>> = Shape<C> & Omit<C, 'label' | 'shape'>
}

/** Lazy codec. */
export type Lazy<D, E = D> = L.Codec.Type<D, E> & L.Codec.Shape<'lazy', { inner: L.Codec.Type<D, E> }>

/** Lazy codec. */
export const lazy = <C extends L.Codec.Type<any, any>>(fn: () => C): lazy.Codec<C> => {
  let inner: any | undefined
  const get = () => (inner ??= fn())
  const c: lazy.Codec<C> = {
    label: 'lazy',
    shape: {
      get inner() {
        return get()
      },
    },
    e: (w: L.Codec.Writer, v: any) => {
      const c = get()
      w.ensure(L._sz(c))
      c.e(w, v)
    },
    d: (r: L.Codec.Reader) => {
      const inner = get()
      r.ensure(L._sz(inner))
      return inner.d(r)
    },
  } as any
  return c
}

/** Returns `value` (and rewinds the reader) when `inner.d` throws. */
export const fallback = <B extends L.Codec.Type<any>>(inner: B, value: L.Codec.Decoded<B>): B => ({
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

/**
 * Transforms the decoded output of a codec, and maps the input back for encoding.
 * Inherits the size (`s`) of the inner codec if it is statically sized.
 */
export const transform: {
  <I_D, I_E, O_D, O_E = O_D>(
    inner: L.Codec.Type<I_D, I_E> & L.Codec.NoBounds,
    decode: (val: I_D) => O_D,
    encode: (val: O_E) => I_E,
  ): transform.Codec<O_D, O_E, L.Codec.Unframed<I_D, I_E>> & L.Codec.NoBounds
  <I_D, I_E, O_D, O_E = O_D, S extends number = number>(
    inner: L.Codec.Sized<I_D, I_E, S>,
    decode: (val: I_D) => O_D,
    encode: (val: O_E) => I_E,
  ): transform.Codec<O_D, O_E, L.Codec.Sized<I_D, I_E, S>>
  <I_D, I_E, O_D, O_E = O_D>(
    inner: L.Codec.Type<I_D, I_E>,
    decode: (val: I_D) => O_D,
    encode: (val: O_E) => I_E,
  ): transform.Codec<O_D, O_E, L.Codec.Type<I_D, I_E>>
} = (inner: L.Codec.Type<any, any>, decode: (val: any) => any, encode: (val: any) => any) => {
  const c: transform.Codec<any, any, any> & { s?: number } = {
    label: 'transform',
    shape: { inner },
    e: (w: L.Codec.Writer, v) => inner.e(w, encode(v)),
    d: (r: L.Codec.Reader) => decode(inner.d(r)),
  }
  if (L.is.sized(inner)) c.s = inner.s
  return c as any
}

export declare namespace transform {
  export type Shape<C extends L.Codec.Type<any, any> = L.Codec.Type<any, any>> = L.Codec.Shape<
    'transform',
    { inner: C }
  >

  export type Codec<D = any, E = D, Inner extends L.Codec.Type<any, any> = L.Codec.Type<any, any>> = L.Codec.Type<
    D,
    E
  > &
    Shape<Inner> &
    (Inner extends L.Codec.Size<infer S> ? L.Codec.Size<S> : {})
}
