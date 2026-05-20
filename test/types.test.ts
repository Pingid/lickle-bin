import { describe, it, expect } from 'vitest'

import * as b from '../src/index.js'

// ---------------- Type-test helpers ----------------
type Eq<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

type Both<A, B> = A extends true ? (B extends true ? true : false) : false

namespace match {
  /** Symmetric Decodable is the same as Encodable and equals T */
  export type Sym<Codec, T> = Both<Eq<b.codec.Decoded<Codec>, T>, Eq<b.codec.Encodable<Codec>, T>>
  /** Codec is dynamic if it is not sized */
  export type Dyn<Codec> = Codec extends b.codec.Sized<any, any, any> ? false : true
  /** Codec is sized if it has a statically-known byte size */
  export type Sz<Codec, N extends number = number> = Codec extends b.codec.Sized<any, any, N> ? true : false
  /** Function return type is equal to the expected type */
  export type Return<F extends (...args: any[]) => any, T> = Eq<ReturnType<F>, T>
  /** Function parameter types are equal to the expected types */
  export type Params<F extends (...args: any[]) => any, T> = Eq<Parameters<F>, T>
}

// =============================================================================
// 1. Scalars — Decoded/Encodable inference & refinement
// =============================================================================
const sc = {
  bool: b.bool(),
  u8: b.u8(),
  i8: b.i8(),
  u16: b.u16(),
  i16: b.i16(),
  u32: b.u32(),
  i32: b.i32(),
  f32: b.f32(),
  f64: b.f64(),
  u64: b.u64(),
  i64: b.i64(),
  varint: b.varint(),
}

export type ScalarTests = Assert<
  | match.Sym<typeof sc.bool, boolean>
  | match.Sym<typeof sc.u8, number>
  | match.Sym<typeof sc.i8, number>
  | match.Sym<typeof sc.u16, number>
  | match.Sym<typeof sc.i16, number>
  | match.Sym<typeof sc.u32, number>
  | match.Sym<typeof sc.i32, number>
  | match.Sym<typeof sc.f32, number>
  | match.Sym<typeof sc.f64, number>
  | match.Sym<typeof sc.u64, bigint>
  | match.Sym<typeof sc.i64, bigint>
  | match.Sym<typeof sc.varint, number>
>

// Refined-overload check: D and E can be narrowed independently.
const ref8 = b.u8<0 | 1>()
const ref8DE = b.u8<1 | 2>()
const refVar = b.varint<42>()
const refU16 = b.u16<10 | 20>(true)

export type RefinedScalarTests = Assert<
  | match.Sym<typeof ref8, 0 | 1>
  | match.Sym<typeof ref8DE, 1 | 2>
  | match.Sym<typeof refVar, 42>
  | match.Sym<typeof refU16, 10 | 20>
>

// =============================================================================
// 2. Strings
// =============================================================================
const st = {
  utf8: b.utf8(),
  raw: b.rawUtf8(),
  cstr: b.cstr(),
}

export type StringTests = Assert<
  match.Sym<typeof st.utf8, string> | match.Sym<typeof st.raw, string> | match.Sym<typeof st.cstr, string>
>

// =============================================================================
// 3. Wrappers — optional, nullable, literal, constant, sized, padded, framed, fallback, lazy
// =============================================================================
const w = {
  opt: b.optional(b.utf8()),
  nul: b.nullable(b.u32()),
  lit: b.literal('a' as const),
  litN: b.literal(7 as const),
  // `constant` preserves V only when the inner codec is refined to that literal too
  // (otherwise V widens to satisfy `Sized<V, V, S>`).
  cst: b.constant(b.u8<255>(), 255 as const),
  cstWide: b.constant(b.u8(), 0xff as const),
  szd: b.sized(b.rawUtf8(), 8),
  pad: b.padded(b.utf8(), 16),
  frm: b.framed(b.utf8()),
  fb: b.fallback(b.utf8(), 'default'),
}

export type WrapTests = Assert<
  | match.Sym<typeof w.opt, string | undefined>
  | match.Sym<typeof w.nul, number | null>
  | match.Sym<typeof w.lit, 'a'>
  | match.Sym<typeof w.litN, 7>
  | match.Sym<typeof w.cst, 255>
  | match.Sym<typeof w.cstWide, number>
  | match.Sym<typeof w.szd, string>
  | match.Sym<typeof w.pad, string>
  | match.Sym<typeof w.frm, string>
  | match.Sym<typeof w.fb, string>
>

// Lazy — self-recursion needs an explicit annotation; verify it threads through.
type Tree = { v: number; ch: Tree[] }
const tree: b.Lazy<Tree, Tree> = b.lazy(() => b.struct({ v: b.u32(), ch: b.list(tree) }))

export type LazyTests = Assert<match.Sym<typeof tree, Tree>>

// =============================================================================
// 3b. fields — selective required/optional toggling
// =============================================================================
const fAll = b.struct({ x: b.u8(), y: b.utf8(), z: b.u32() })
const fOpt = b.partial(b.struct({ x: b.u8(), y: b.utf8(), z: b.u32() }))

const fi = {
  // Form 1 — exhaustive boolean map: `false` wraps, `true` strips optional.
  bool: b.fields(fAll, { x: true, y: false, z: true }),
  boolUnwrap: b.fields(fOpt, { x: true, y: true, z: false }),
  // Form 2 — wrap selected keys (others preserved).
  selOpt: b.fields(fAll, { optional: ['y'] }),
  // Form 2 — unwrap selected optional keys (others preserved).
  selReq: b.fields(fOpt, { required: ['x', 'z'] }),
  // Form 2 — required on a non-optional struct is a no-op.
  reqNoOp: b.fields(fAll, { required: ['x', 'z'] }),
  // Form 2 — empty options object is identity.
  empty: b.fields(fAll, {}),
}

export type FieldsTests = Assert<
  | match.Sym<typeof fi.bool, { x: number; y?: string; z: number }>
  | match.Sym<typeof fi.boolUnwrap, { x: number; y: string; z?: number }>
  | match.Sym<typeof fi.selOpt, { x: number; y?: string; z: number }>
  | match.Sym<typeof fi.selReq, { x: number; y?: string; z: number }>
  | match.Sym<typeof fi.reqNoOp, { x: number; y: string; z: number }>
  | match.Sym<typeof fi.empty, { x: number; y: string; z: number }>
>
// =============================================================================
// 4. Composite codecs — struct, tuple, list, array, partial, intersect
// =============================================================================
const c = {
  struct: b.struct({ a: b.u8(), b: b.utf8(), c: b.optional(b.u32()) }),
  structSized: b.struct({ a: b.u8(), b: b.u32(), c: b.bool() }),
  tuple: b.tuple(b.u8(), b.u16(), b.utf8()),
  tupleSized: b.tuple(b.u8(), b.u32()),
  list: b.list(b.utf8()),
  listSized: b.list(b.u32()),
  array: b.array(b.u32(), 4),
  partial: b.partial(b.struct({ x: b.u8(), y: b.utf8() })),
  partialKeepsOptional: b.partial(b.struct({ x: b.u8(), y: b.optional(b.utf8()) })),

  intersectOverride: b.intersect(b.struct({ a: b.u8() }), b.struct({ a: b.u32() })),
  intersectOptional: b.intersect(b.struct({ a: b.u8() }), b.partial(b.struct({ b: b.u32() }))),
  intersectVariadic: b.intersect(b.struct({ a: b.u8() }), b.struct({ b: b.u32() }), b.struct({ c: b.utf8() })),
  intersectVariadicSized: b.intersect(b.struct({ a: b.u8() }), b.struct({ b: b.u32() }), b.struct({ c: b.f32() })),
}

export type CompositeTests = Assert<
  | match.Sym<typeof c.struct, { a: number; b: string; c?: number | undefined }>
  | match.Sym<typeof c.structSized, { a: number; b: number; c: boolean }>
  | match.Sym<typeof c.tuple, [number, number, string]>
  | match.Sym<typeof c.tupleSized, [number, number]>
  | match.Sym<typeof c.list, string[]>
  | match.Sym<typeof c.listSized, number[]>
  | match.Sym<typeof c.array, number[] & { length: 4 }>
  // `partial` adds the `Optional &` flag without changing `Decoded` — fields stay non-undefined
  | match.Sym<typeof c.partial, { x?: number; y?: string }>
  // Already-optional fields preserve their `| undefined` value type
  | match.Sym<typeof c.partialKeepsOptional, { x?: number; y?: string | undefined }>
  // `b` overrides `a` on overlap
  | match.Sym<typeof c.intersectOverride, { a: number }>
  | match.Sym<typeof c.intersectOptional, { a: number; b?: number }>
  | match.Sym<typeof c.intersectVariadic, { a: number; b: number; c: string }>
  | match.Sym<typeof c.intersectVariadicSized, { a: number; b: number; c: number }>
>

// =============================================================================
// 5. Unions — keyed, tagged (literal & constant tags), fixed-size variants
// =============================================================================
const u = {
  keyed: b.union({ a: b.u8(), b: b.utf8() }),
  keyedFixed: b.union.fixed({ a: b.u8(), b: b.u32() }),
  taggedLit: b.union('k', [
    b.struct({ k: b.literal('a' as const), v: b.u8() }),
    b.struct({ k: b.literal('b' as const), v: b.utf8() }),
  ]),
  // Refined inner codecs preserve the tag literal in Decoded (V matches Sized<V, V, S>).
  taggedConst: b.union('k', [
    b.struct({ k: b.constant(b.u8<1>(), 1 as const), v: b.u16() }),
    b.struct({ k: b.constant(b.u8<2>(), 2 as const), v: b.u32() }),
  ]),
  taggedFixedLit: b.union.fixed('k', [
    b.struct({ k: b.literal('a' as const), v: b.u8() }),
    b.struct({ k: b.literal('b' as const), v: b.u16() }),
  ]),
}

export type UnionTests = Assert<
  | match.Sym<typeof u.keyed, { a: number } | { b: string }>
  | match.Sym<typeof u.keyedFixed, { a: number } | { b: number }>
  | match.Sym<typeof u.taggedLit, { k: 'a'; v: number } | { k: 'b'; v: string }>
  | match.Sym<typeof u.taggedConst, { k: 1; v: number } | { k: 2; v: number }>
  | match.Sym<typeof u.taggedFixedLit, { k: 'a'; v: number } | { k: 'b'; v: number }>
>

// =============================================================================
// 6. Typed-array codecs
// =============================================================================
const ta = {
  u8: b.typed(Uint8Array),
  i32: b.typed(Int32Array, true),
  f64: b.typed(Float64Array),
  bi64: b.typed(BigInt64Array),
}

// `Uint8Array` etc. are generic over their backing buffer in modern lib.dom.
// `InstanceType<Ctor>` matches what `b.typed(Ctor)` actually decodes to.
export type TypedArrayTests = Assert<
  | match.Sym<typeof ta.u8, InstanceType<typeof Uint8Array>>
  | match.Sym<typeof ta.i32, InstanceType<typeof Int32Array>>
  | match.Sym<typeof ta.f64, InstanceType<typeof Float64Array>>
  | match.Sym<typeof ta.bi64, InstanceType<typeof BigInt64Array>>
>

// =============================================================================
// 7. Sizedness propagation — composites of sized members carry a static `s`
// =============================================================================
// `Sized<D, E, S>` adds `{ s: S }`; check via subtype of `Sized<any, any, any>`.
type Sz<C> = C extends b.codec.Sized<any, any, any> ? true : false

const sz = {
  // scalars
  u8: b.u8(),
  bool: b.bool(),
  varint: b.varint(),
  utf8: b.utf8(),
  raw: b.rawUtf8(),
  // wrappers
  literal: b.literal('a' as const),
  constant: b.constant(b.u8(), 1 as const),
  sizedW: b.sized(b.rawUtf8(), 8),
  paddedW: b.padded(b.utf8(), 16),
  framedW: b.framed(b.utf8()),
  optionalW: b.optional(b.u8()),
  nullableW: b.nullable(b.u8()),
  fallbackSized: b.fallback(b.u8(), 0),
  fallbackUnsized: b.fallback(b.utf8(), ''),
  // composites
  structSized: b.struct({ a: b.u8(), b: b.u32() }),
  structMixed: b.struct({ a: b.u8(), b: b.utf8() }),
  tupleSized: b.tuple(b.u8(), b.u32()),
  tupleMixed: b.tuple(b.u8(), b.utf8()),
  array: b.array(b.u32(), 4),
  list: b.list(b.u8()),
  // nested composites — sizedness is transitive through fully-sized children
  nestedSized: b.struct({ a: b.struct({ b: b.u8() }), c: b.array(b.u32(), 4) }),
  nestedMixed: b.struct({ a: b.struct({ b: b.u8() }), c: b.list(b.u8()) }),
  // unions
  unionFixedKeyed: b.union.fixed({ a: b.u8(), b: b.u16() }),
  unionFixedTagged: b.union.fixed('k', [
    b.struct({ k: b.literal('a' as const), v: b.u8() }),
    b.struct({ k: b.literal('b' as const), v: b.u16() }),
  ]),
  unionKeyed: b.union({ a: b.u8(), b: b.utf8() }),
  // typed arrays are greedy (no static size)
  typedU8: b.typed(Uint8Array),
}

// Composites of sized members → sized.
export type SizedPositive = Assert<
  | Eq<Sz<typeof sz.u8>, true>
  | Eq<Sz<typeof sz.bool>, true>
  | Eq<Sz<typeof sz.literal>, true>
  | Eq<Sz<typeof sz.constant>, true>
  | Eq<Sz<typeof sz.sizedW>, true>
  | Eq<Sz<typeof sz.paddedW>, true>
  | Eq<Sz<typeof sz.fallbackSized>, true>
  | Eq<Sz<typeof sz.structSized>, true>
  | Eq<Sz<typeof sz.tupleSized>, true>
  | Eq<Sz<typeof sz.array>, true>
  | Eq<Sz<typeof sz.nestedSized>, true>
  | Eq<Sz<typeof sz.unionFixedKeyed>, true>
  | Eq<Sz<typeof sz.unionFixedTagged>, true>
>

// Mixed / greedy / dynamic-prefix codecs → not sized.
export type SizedNegative = Assert<
  | match.Dyn<typeof sz.varint>
  | match.Dyn<typeof sz.utf8>
  | match.Dyn<typeof sz.raw>
  | match.Dyn<typeof sz.framedW>
  | match.Dyn<typeof sz.optionalW>
  | match.Dyn<typeof sz.nullableW>
  | match.Dyn<typeof sz.fallbackUnsized>
  | match.Dyn<typeof sz.structMixed>
  | match.Dyn<typeof sz.tupleMixed>
  | match.Dyn<typeof sz.list>
  | match.Dyn<typeof sz.nestedMixed>
  | match.Dyn<typeof sz.unionKeyed>
  | match.Dyn<typeof sz.typedU8>
>

// `sized(c, N)`, scalars, `literal`, `constant` preserve the literal `s`.
// Other sized constructors collapse to `s: number`.
export type SizedLiteralTests = Assert<
  | match.Sz<typeof sz.u8, 1>
  | match.Sz<typeof sz.literal, 0>
  | match.Sz<typeof sz.constant, 1>
  | match.Sz<typeof sz.sizedW, 8>
  | match.Sz<typeof sz.paddedW, 16>
  // Composite codecs carry sizedness but not the literal size at the type level.
  | match.Sz<typeof sz.structSized>
  | match.Sz<typeof sz.tupleSized>
  | match.Sz<typeof sz.array>
  | match.Sz<typeof sz.unionFixedKeyed>
>

// =============================================================================
// 8. Top-level Decoded / Encodable extraction
// =============================================================================
export type TopLevelTests = Assert<
  | match.Sym<typeof c.struct, { a: number; b: string; c?: number | undefined }>
  // Non-codec input: yields `never`.
  | match.Sym<{ foo: 'bar' }, never>
  | match.Sym<{ foo: 'bar' }, never>
>

// =============================================================================
// 9. Lens & BoundLens — drilling, $read/$write/$slice/bind
// =============================================================================
const lc = b.struct({
  a: b.u8(),
  b: b.tuple(b.u16(), b.u32()),
  c: b.array(b.u32(), 4),
  d: b.list(b.utf8()),
  e: b.union.fixed({ x: b.u8(), y: b.u16() }),
})
const lns = b.lens(lc)
// Type-only handle — `bind(emptyBuf)` would actually decode list/union views,
// which fail on an empty buffer at module load.
declare const bnd: ReturnType<typeof lns.bind>

export type LensTests = Assert<
  // Struct field lens: $read returns D, $write takes E.
  | match.Return<typeof lns.a.$read, number>
  | match.Return<typeof lns.a.$slice, Uint8Array>
  // Tuple drill (homomorphic mapping preserves indices).
  | Eq<ReturnType<(typeof lns.b)[0]['$read']>, number>
  | Eq<ReturnType<(typeof lns.b)[1]['$read']>, number>
  // Fixed array: at(i) returns Lens<I> with .$read.
  | Eq<ReturnType<ReturnType<typeof lns.c.at>['$read']>, number>
  // Bound lens: $read takes no args; $write takes E directly.
  | Eq<ReturnType<typeof bnd.a.$read>, number>
  | Eq<Parameters<typeof bnd.a.$write>[0], number>
  | Eq<Parameters<typeof bnd.a.$write>['length'], 1>
  // List on the unbound side: `.bind(buf)` materialises a `BoundList<I>`.
  | Eq<ReturnType<ReturnType<typeof lns.d.bind>['at']>, string>
  // List on the bound side: already a BoundList, `.at(i)` returns Decoded.
  | Eq<ReturnType<typeof bnd.d.at>, string>
  // Keyed-union variant lens: per-key access yields `D | undefined` (variant may be unset).
  | Eq<ReturnType<typeof lns.e.x.$read>, number | undefined>
  | Eq<ReturnType<typeof bnd.e.x.$read>, number | undefined>
>

// =============================================================================
// 10. Negative type tests — greedy codec guards
// =============================================================================
// Each call must be a type error; wrapped in an unreachable function so runtime
// never executes them (some, like `b.partial({})`, would throw at call time).
export const _greedyGuards = () => {
  // @ts-expect-error
  b.union('tag', [b.struct({ tag: b.literal('a'), a: b.rawUtf8() })])
  // @ts-expect-error
  b.struct({ a: b.rawUtf8() })
  // @ts-expect-error
  b.partial({ a: b.rawUtf8() })
  // @ts-expect-error
  b.tuple(b.rawUtf8())
  // @ts-expect-error
  b.list(b.rawUtf8())
  // @ts-expect-error
  b.array(b.rawUtf8())
}

// =============================================================================
// 11. Behavioural — kitchen-sink encode/decode roundtrip
// =============================================================================
describe('inference: end-to-end roundtrip', () => {
  const sink = b.struct({
    // primitives
    u8: b.u8(),
    u16: b.u16(),
    u32: b.u32(),
    i8: b.i8(),
    i16: b.i16(),
    i32: b.i32(),
    f32: b.f32(),
    f64: b.f64(),
    i64: b.i64(),
    u64: b.u64(),
    bool: b.bool(),
    // strings
    utf8: b.utf8(),
    fixed: b.sized(b.rawUtf8(), 3),
    // wrappers
    opt: b.optional(b.utf8()),
    nul: b.nullable(b.utf8()),
    // composites
    list: b.list(b.utf8()),
    tup: b.tuple(b.u8(), b.u16(), b.u32()),
    inner: b.struct({ a: b.utf8(), b: b.utf8(), opt: b.optional(b.utf8()) }),
    partial: b.partial(b.struct({ a: b.utf8(), b: b.utf8() })),
    // unions
    tagged: b.union('tag', [
      b.struct({ tag: b.literal('a'), a: b.utf8() }),
      b.struct({ tag: b.literal('b'), b: b.utf8() }),
    ]),
    keyed: b.union({ a: b.u8(), b: b.utf8() }),
    // intersect
    inter: b.intersect(b.struct({ a: b.utf8() }), b.partial(b.struct({ b: b.utf8() }))),
  })

  it('encodes and decodes a fully populated value', () => {
    const value: b.codec.Decoded<typeof sink> = {
      u8: 10,
      u16: 10,
      u32: 10,
      i8: 10,
      i16: 10,
      i32: 10,
      f32: 10,
      f64: 10,
      i64: 10n,
      u64: 10n,
      bool: true,
      utf8: 'hello',
      fixed: '123',
      opt: 'present',
      nul: null,
      list: ['a', 'b'],
      tup: [1, 2, 3],
      inner: { a: 'foo', b: 'bar' },
      partial: { a: 'x' },
      tagged: { tag: 'a', a: 'aa' },
      keyed: { b: 'kb' },
      inter: { a: 'foo', b: 'bar' },
    }
    const [decoded] = b.decode(sink, b.encode(sink, value))
    expect(decoded).toEqual(value)
  })

  it('round-trips with optional/nullable absent', () => {
    const value: b.codec.Decoded<typeof sink> = {
      u8: 0,
      u16: 0,
      u32: 0,
      i8: 0,
      i16: 0,
      i32: 0,
      f32: 0,
      f64: 0,
      i64: 0n,
      u64: 0n,
      bool: false,
      utf8: '',
      fixed: '\0\0\0',
      nul: 'x',
      list: [],
      tup: [0, 0, 0],
      inner: { a: '', b: '' },
      partial: {},
      tagged: { tag: 'b', b: '' },
      keyed: { a: 0 },
      inter: { a: '' },
    }
    const [decoded] = b.decode(sink, b.encode(sink, value))
    expect(decoded).toEqual(value)
  })
})
