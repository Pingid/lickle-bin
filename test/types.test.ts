import { describe, it, expect } from 'vitest'

import * as b from '../src/index.js'

// ---------------- Type-test helpers ----------------
type Eq<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T
type D<C> = b.codec.Decoded<C>
type E<C> = b.codec.Encodable<C>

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

export type ScalarTests = [
  Assert<Eq<D<typeof sc.bool>, boolean>>,
  Assert<Eq<E<typeof sc.bool>, boolean>>,
  Assert<Eq<D<typeof sc.u8>, number>>,
  Assert<Eq<E<typeof sc.u8>, number>>,
  Assert<Eq<D<typeof sc.i8>, number>>,
  Assert<Eq<D<typeof sc.u16>, number>>,
  Assert<Eq<D<typeof sc.i16>, number>>,
  Assert<Eq<D<typeof sc.u32>, number>>,
  Assert<Eq<D<typeof sc.i32>, number>>,
  Assert<Eq<D<typeof sc.f32>, number>>,
  Assert<Eq<D<typeof sc.f64>, number>>,
  Assert<Eq<D<typeof sc.u64>, bigint>>,
  Assert<Eq<E<typeof sc.u64>, bigint>>,
  Assert<Eq<D<typeof sc.i64>, bigint>>,
  Assert<Eq<D<typeof sc.varint>, number>>,
]

// Refined-overload check: D and E can be narrowed independently.
const ref8 = b.u8<0 | 1>()
const ref8DE = b.u8<1 | 2>()
const refVar = b.varint<42>()
const refU16 = b.u16<10 | 20>(true)

export type RefinedScalarTests = [
  Assert<Eq<D<typeof ref8>, 0 | 1>>,
  Assert<Eq<E<typeof ref8>, 0 | 1>>,
  Assert<Eq<D<typeof ref8DE>, 1 | 2>>,
  Assert<Eq<E<typeof ref8DE>, 1 | 2>>,
  Assert<Eq<D<typeof refVar>, 42>>,
  Assert<Eq<D<typeof refU16>, 10 | 20>>,
]

// =============================================================================
// 2. Strings
// =============================================================================
const st = {
  utf8: b.utf8(),
  raw: b.rawUtf8(),
  cstr: b.cstr(),
}

export type StringTests = [
  Assert<Eq<D<typeof st.utf8>, string>>,
  Assert<Eq<E<typeof st.utf8>, string>>,
  Assert<Eq<D<typeof st.raw>, string>>,
  Assert<Eq<D<typeof st.cstr>, string>>,
]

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

export type WrapTests = [
  Assert<Eq<D<typeof w.opt>, string | undefined>>,
  Assert<Eq<E<typeof w.opt>, string | undefined>>,
  Assert<Eq<D<typeof w.nul>, number | null>>,
  Assert<Eq<E<typeof w.nul>, number | null>>,
  Assert<Eq<D<typeof w.lit>, 'a'>>,
  Assert<Eq<E<typeof w.lit>, 'a'>>,
  Assert<Eq<D<typeof w.litN>, 7>>,
  Assert<Eq<D<typeof w.cst>, 255>>,
  Assert<Eq<E<typeof w.cst>, 255>>,
  // Without refined inner, V widens to `number`.
  Assert<Eq<D<typeof w.cstWide>, number>>,
  Assert<Eq<D<typeof w.szd>, string>>,
  Assert<Eq<D<typeof w.pad>, string>>,
  Assert<Eq<D<typeof w.frm>, string>>,
  Assert<Eq<D<typeof w.fb>, string>>,
]

// Lazy — self-recursion needs an explicit annotation; verify it threads through.
type Tree = { v: number; ch: Tree[] }
const tree: b.Lazy<Tree, Tree> = b.lazy(() => b.struct({ v: b.u32(), ch: b.list(tree) }))

export type LazyTests = [Assert<Eq<D<typeof tree>, Tree>>, Assert<Eq<E<typeof tree>, Tree>>]

// =============================================================================
// 4. Composite codecs — struct, tuple, list, array, map, set, partial, intersect
// =============================================================================
const c = {
  struct: b.struct({ a: b.u8(), b: b.utf8(), c: b.optional(b.u32()) }),
  structSized: b.struct({ a: b.u8(), b: b.u32(), c: b.bool() }),
  tuple: b.tuple(b.u8(), b.u16(), b.utf8()),
  tupleSized: b.tuple(b.u8(), b.u32()),
  list: b.list(b.utf8()),
  listSized: b.list(b.u32()),
  array: b.array(b.u32(), 4),
  map: b.map(b.utf8(), b.u32()),
  set: b.set(b.utf8()),
  partial: b.partial(b.struct({ x: b.u8(), y: b.utf8() })),
  partialKeepsOptional: b.partial(b.struct({ x: b.u8(), y: b.optional(b.utf8()) })),
  intersect: b.intersect(b.struct({ a: b.u8() }), b.struct({ b: b.u32() })),
  intersectOverride: b.intersect(b.struct({ a: b.u8() }), b.struct({ a: b.u32() })),
  intersectOptional: b.intersect(b.struct({ a: b.u8() }), b.partial(b.struct({ b: b.u32() }))),
}

export type CompositeTests = [
  Assert<Eq<D<typeof c.struct>, { a: number; b: string; c?: number | undefined }>>,
  Assert<Eq<E<typeof c.struct>, { a: number; b: string; c?: number | undefined }>>,
  Assert<Eq<D<typeof c.structSized>, { a: number; b: number; c: boolean }>>,
  Assert<Eq<D<typeof c.tuple>, [number, number, string]>>,
  Assert<Eq<E<typeof c.tuple>, [number, number, string]>>,
  Assert<Eq<D<typeof c.tupleSized>, [number, number]>>,
  Assert<Eq<D<typeof c.list>, string[]>>,
  Assert<Eq<E<typeof c.list>, string[]>>,
  Assert<Eq<D<typeof c.listSized>, number[]>>,
  Assert<Eq<D<typeof c.array>, number[] & { length: 4 }>>,
  Assert<Eq<E<typeof c.array>, number[] & { length: 4 }>>,
  Assert<Eq<D<typeof c.map>, Map<string, number>>>,
  Assert<Eq<E<typeof c.map>, Map<string, number>>>,
  Assert<Eq<D<typeof c.set>, Set<string>>>,
  // `partial` adds the `Optional &` flag without changing `Decoded` — fields stay non-undefined.
  Assert<Eq<D<typeof c.partial>, { x?: number; y?: string }>>,
  // Already-optional fields preserve their `| undefined` value type.
  Assert<Eq<D<typeof c.partialKeepsOptional>, { x?: number; y?: string | undefined }>>,
  Assert<Eq<D<typeof c.intersect>, { a: number; b: number }>>,
  // `b` overrides `a` on overlap.
  Assert<Eq<D<typeof c.intersectOverride>, { a: number }>>,
  Assert<Eq<D<typeof c.intersectOptional>, { a: number; b?: number }>>,
]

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

export type UnionTests = [
  Assert<Eq<D<typeof u.keyed>, { a: number } | { b: string }>>,
  Assert<Eq<E<typeof u.keyed>, { a: number } | { b: string }>>,
  Assert<Eq<D<typeof u.keyedFixed>, { a: number } | { b: number }>>,
  Assert<Eq<D<typeof u.taggedLit>, { k: 'a'; v: number } | { k: 'b'; v: string }>>,
  Assert<Eq<E<typeof u.taggedLit>, { k: 'a'; v: number } | { k: 'b'; v: string }>>,
  Assert<Eq<D<typeof u.taggedConst>, { k: 1; v: number } | { k: 2; v: number }>>,
  Assert<Eq<D<typeof u.taggedFixedLit>, { k: 'a'; v: number } | { k: 'b'; v: number }>>,
]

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
export type TypedArrayTests = [
  Assert<Eq<D<typeof ta.u8>, InstanceType<typeof Uint8Array>>>,
  Assert<Eq<E<typeof ta.u8>, InstanceType<typeof Uint8Array>>>,
  Assert<Eq<D<typeof ta.i32>, InstanceType<typeof Int32Array>>>,
  Assert<Eq<D<typeof ta.f64>, InstanceType<typeof Float64Array>>>,
  Assert<Eq<D<typeof ta.bi64>, InstanceType<typeof BigInt64Array>>>,
]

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
  map: b.map(b.u8(), b.u8()),
  set: b.set(b.u8()),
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
export type SizedPositive = [
  Assert<Eq<Sz<typeof sz.u8>, true>>,
  Assert<Eq<Sz<typeof sz.bool>, true>>,
  Assert<Eq<Sz<typeof sz.literal>, true>>,
  Assert<Eq<Sz<typeof sz.constant>, true>>,
  Assert<Eq<Sz<typeof sz.sizedW>, true>>,
  Assert<Eq<Sz<typeof sz.paddedW>, true>>,
  Assert<Eq<Sz<typeof sz.fallbackSized>, true>>,
  Assert<Eq<Sz<typeof sz.structSized>, true>>,
  Assert<Eq<Sz<typeof sz.tupleSized>, true>>,
  Assert<Eq<Sz<typeof sz.array>, true>>,
  Assert<Eq<Sz<typeof sz.nestedSized>, true>>,
  Assert<Eq<Sz<typeof sz.unionFixedKeyed>, true>>,
  Assert<Eq<Sz<typeof sz.unionFixedTagged>, true>>,
]

// Mixed / greedy / dynamic-prefix codecs → not sized.
export type SizedNegative = [
  Assert<Eq<Sz<typeof sz.varint>, false>>,
  Assert<Eq<Sz<typeof sz.utf8>, false>>,
  Assert<Eq<Sz<typeof sz.raw>, false>>,
  Assert<Eq<Sz<typeof sz.framedW>, false>>,
  Assert<Eq<Sz<typeof sz.optionalW>, false>>,
  Assert<Eq<Sz<typeof sz.nullableW>, false>>,
  Assert<Eq<Sz<typeof sz.fallbackUnsized>, false>>,
  Assert<Eq<Sz<typeof sz.structMixed>, false>>,
  Assert<Eq<Sz<typeof sz.tupleMixed>, false>>,
  Assert<Eq<Sz<typeof sz.list>, false>>,
  Assert<Eq<Sz<typeof sz.map>, false>>,
  Assert<Eq<Sz<typeof sz.set>, false>>,
  Assert<Eq<Sz<typeof sz.nestedMixed>, false>>,
  Assert<Eq<Sz<typeof sz.unionKeyed>, false>>,
  Assert<Eq<Sz<typeof sz.typedU8>, false>>,
]

// `sized(c, N)`, scalars, `literal`, `constant` preserve the literal `s`.
// Other sized constructors collapse to `s: number`.
export type SizedLiteralTests = [
  Assert<Eq<(typeof sz.u8)['s'], 1>>,
  Assert<Eq<(typeof sz.literal)['s'], 0>>,
  Assert<Eq<(typeof sz.constant)['s'], 1>>,
  Assert<Eq<(typeof sz.sizedW)['s'], 8>>,
  Assert<Eq<(typeof sz.paddedW)['s'], 16>>,
  // Composite codecs carry sizedness but not the literal size at the type level.
  Assert<Eq<(typeof sz.structSized)['s'], number>>,
  Assert<Eq<(typeof sz.tupleSized)['s'], number>>,
  Assert<Eq<(typeof sz.array)['s'], number>>,
  Assert<Eq<(typeof sz.unionFixedKeyed)['s'], number>>,
]

// =============================================================================
// 8. Top-level Decoded / Encodable extraction
// =============================================================================
export type TopLevelTests = [
  // Codec input: extracts D / E.
  Assert<Eq<D<typeof c.struct>, { a: number; b: string; c?: number | undefined }>>,
  Assert<Eq<E<typeof c.struct>, { a: number; b: string; c?: number | undefined }>>,
  // Non-codec input: yields `never`.
  Assert<Eq<D<{ foo: 'bar' }>, never>>,
  Assert<Eq<E<{ foo: 'bar' }>, never>>,
]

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

export type LensTests = [
  // Struct field lens: $read returns D, $write takes E.
  Assert<Eq<ReturnType<typeof lns.a.$read>, number>>,
  Assert<Eq<Parameters<typeof lns.a.$write>[1], number>>,
  Assert<Eq<ReturnType<typeof lns.a.$slice>, Uint8Array>>,
  // Tuple drill (homomorphic mapping preserves indices).
  Assert<Eq<ReturnType<(typeof lns.b)[0]['$read']>, number>>,
  Assert<Eq<ReturnType<(typeof lns.b)[1]['$read']>, number>>,
  // Fixed array: at(i) returns Lens<I> with .$read.
  Assert<Eq<ReturnType<ReturnType<typeof lns.c.at>['$read']>, number>>,
  // Bound lens: $read takes no args; $write takes E directly.
  Assert<Eq<ReturnType<typeof bnd.a.$read>, number>>,
  Assert<Eq<Parameters<typeof bnd.a.$write>[0], number>>,
  Assert<Eq<Parameters<typeof bnd.a.$write>['length'], 1>>,
  // List on the unbound side: `.bind(buf)` materialises a `BoundList<I>`.
  Assert<Eq<ReturnType<ReturnType<typeof lns.d.bind>['at']>, string>>,
  // List on the bound side: already a BoundList, `.at(i)` returns Decoded.
  Assert<Eq<ReturnType<typeof bnd.d.at>, string>>,
  // Keyed-union variant lens: per-key access yields `D | undefined` (variant may be unset).
  Assert<Eq<ReturnType<typeof lns.e.x.$read>, number | undefined>>,
  Assert<Eq<ReturnType<typeof bnd.e.x.$read>, number | undefined>>,
]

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
