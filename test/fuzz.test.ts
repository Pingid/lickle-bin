import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import * as b from '../src/index.js'

// =========================================
// 1. Define Fast-Check Generators (Arbitraries)
// =========================================

// Primitives
const arb = {
  u8: fc.integer({ min: 0, max: 255 }),
  u16: fc.integer({ min: 0, max: 65535 }),
  // Use max safe integer for JS numbers to avoid precision issues before float conversion
  u32: fc.integer({ min: 0, max: 2 ** 32 - 1 }),
  i8: fc.integer({ min: -128, max: 127 }),
  i16: fc.integer({ min: -32768, max: 32767 }),
  i32: fc.integer({ min: -(2 ** 31), max: 2 ** 31 - 1 }),
  // standard floats (including infinity, NaN, negative zero)
  f32: fc.float(),
  f64: fc.double(),
  // BigInts
  u64: fc.bigInt(0n, BigInt(Number.MAX_SAFE_INTEGER) - 1n),
  i64: fc.bigInt(-BigInt(Number.MAX_SAFE_INTEGER), BigInt(Number.MAX_SAFE_INTEGER) - 1n),
  // Strings & Bytes
  bool: fc.boolean(),
  // fullUnicodeString tests weird emojis, zero-width characters, etc.
  str: fc.string({ unit: 'grapheme' }),
}

// Complex "Kitchen Sink" Generator
// This creates deeply nested random data structures.
const arbitraryKitchenSink = fc.record({
  primitives: fc.record({
    u8: arb.u8,
    u32: arb.u32,
    i16: arb.i16,
    f64: arb.f64,
    bool: arb.bool,
  }),
  bigNumbers: fc.record({
    u64: arb.u64,
    i64: arb.i64,
  }),
  strings: fc.record({
    standard: arb.str,
    // nullable: fc.option(arb.str, { nil: null }),
    // optional: fc.option(arb.str, { nil: undefined }),
  }),
  // buffers: fc.record({
  //   raw: arb.bytes,
  //   arrayOfUint8: fc.array(arb.u8), // Alternative way to represent bytes
  // }),
  collections: fc.record({
    // Nested arrays of complex objects
    numArray: fc.array(arb.i32),
    structArray: fc.array(
      fc.record({
        // id: arb.vuint,
        tags: fc.array(arb.str),
      }),
    ),
    // tuple: fc.tuple(arb.u8, arb.str, arb.f32),
  }),
  // unions: fc.record({
  //   // Tagged Union: Generates ['tag', value] tuple
  //   tagged: fc.oneof(fc.tuple(fc.constant('ok'), arb.str), fc.tuple(fc.constant('err'), arb.i32)),
  //   // Discriminated Union: Generates { kind: 'tag', ...fields } object
  //   discriminated: fc.oneof(
  //     fc.record({ kind: fc.constant('A'), valA: arb.u16 }),
  //     fc.record({ kind: fc.constant('B'), valB: arb.f64 }),
  //     fc.record({ kind: fc.constant('C'), valC: arb.bool }),
  //   ),
  // }),
  // Deeply nested recursive-like structure containing options and arrays
  // nestedDeep: fc.array(
  //   fc.option(
  //     fc.record({
  //       label: arb.str,
  //       data: fc.oneof(arb.u32, arb.bytes),
  //     }),
  //   ),
  // ),
})

// =========================================
// 2. Define Matching Bincode Schema
// =========================================

// This MUST match the structure of `arbitraryKitchenSink` exactly.
const schemaKitchenSink = b.struct({
  primitives: b.struct({
    u8: b.u8(),
    u32: b.u32(),
    i16: b.i16(),
    f64: b.f64(),
    bool: b.bool(),
  }),
  bigNumbers: b.struct({
    u64: b.u64(),
    i64: b.i64(),
  }),
  strings: b.struct({
    standard: b.str(),
    // nullable: b.nullable(b.str()),
    // optional: b.optional(b.str()),
  }),
  // buffers: b.struct({
  //   raw: b.bytes(),
  //   arrayOfUint8: b.array(b.u8()),
  // }),
  collections: b.struct({
    numArray: b.array(b.i32()),
    structArray: b.array(
      b.struct({
        // id: b.vuint(),
        tags: b.array(b.str()),
      }),
    ),
    // tuple: b.tuple(b.u8(), b.str(), b.f32()),
  }),
  // unions: b.struct({
  //   tagged: b.taggedUnion({
  //     ok: b.str(),
  //     err: b.i32(),
  //   }),
  //   discriminated: b.discriminatedUnion('kind', [
  //     b.struct({ kind: b.literal('A'), valA: b.u16() }),
  //     b.struct({ kind: b.literal('B'), valB: b.f64() }),
  //     b.struct({ kind: b.literal('C'), valC: b.bool() }),
  //   ]),
  // }),
  // nestedDeep: b.array(
  //   b.optional(
  //     b.struct({
  //       label: b.str(),
  //       // We don't have an untagged union codec yet, so we use a structured approach for fuzzing here
  //       // Ideally you would add a `b.union([b.u32(), b.bytes()])` codec later.
  //       // For now, let's simplify this specific nested part to fit current capabilities:
  //       data: b.bytes(),
  //     }),
  //   ),
  // ),
})

// =========================================
// 3. The Fuzz Test
// =========================================

const assertSymmetric = (data: any) => {
  const model = b.compile(schemaKitchenSink)
  const encoded = model.encode(data as any)
  const decoded = model.decode(encoded)
  expect(decoded).toEqual(data)
}

describe('Fuzz Testing: Kitchen Sink', () => {
  it('should symmetrically encode and decode complex nested structures', () => {
    // Run 10,000 random tests
    fc.assert(
      fc.property(arbitraryKitchenSink, (data) => assertSymmetric(data)),
      { numRuns: 10_000, verbose: true },
    )
  })
})
