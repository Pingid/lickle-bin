import { it, expect } from 'vitest'

import * as b from '../src/index.js'

export const test = b.struct({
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

  str: b.str(),
  // utf8Fixed: b.str(),
  // optional1: b.str(),
  // optional2: b.str(),

  // nullable1: b.str(),
  // nullable2: b.str(),

  array: b.array(b.str()),
  // tuple: b.tuple(b.u8(), b.u16(), b.u32()),
  // struct: b.struct({ a: b.str(), b: b.str(), optional: b.optional(b.str()) }),
  // partial: b.partial(b.struct({ a: b.str(), b: b.str(), optional: b.optional(b.str()) })),

  // taggedUnion: b.taggedUnion({
  //   one: b.struct({ type: b.u8(), name: b.str() }),
  //   two: b.array(b.u8()),
  // }),

  // discriminatedUnion: b.discriminatedUnion('tag', [
  //   b.struct({ tag: b.literal('a'), a: b.str() }),
  //   b.struct({ tag: b.literal('b'), b: b.str() }),
  // ]),

  // json: b.json<{ a: string; b: number }>(),
  // intersection: b.intersection([b.struct({ a: b.str() }), b.partial(b.struct({ b: b.str() }))]),
})

it('should encode and decode', () => {
  type Encode = b.TypeOf<typeof test>
  const value: Encode = {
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
    str: 'Some foo some bar',
    // utf8Fixed: '123',
    // optional2: '456',
    // nullable1: null,
    // nullable2: 'test',
    array: ['test', 'test2'],
    // tuple: [1, 2, 3],
    // struct: { b: 'bar', a: 'foo' },
    // partial: { a: 'foo', optional: 'test' },
    // taggedUnion: ['two', [1]],
    // discriminatedUnion: { tag: 'a', a: 'foo' },
    // json: { a: 'foo', b: 10 },
    // intersection: { a: 'foo', b: 'bar' },
  }
  const model = b.compile(test)
  const encoded = model.encode(value)
  const decoded = model.decode(encoded)
  expect(decoded).toEqual(value)
})

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

export type EncodeTypeInferTests = [
  Assert<Equal<b.TypeOf<typeof test.shape.u8>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.u16>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.u32>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i8>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i16>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i32>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.f32>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.f64>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i64>, bigint>>,
  Assert<Equal<b.TypeOf<typeof test.shape.u64>, bigint>>,
  Assert<Equal<b.TypeOf<typeof test.shape.str>, string>>,
  Assert<Equal<b.TypeOf<typeof test.shape.array>, string[]>>,
]

export type DecodeTypeInferTests = [
  Assert<Equal<b.TypeOf<typeof test.shape.u8>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.u16>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.u32>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i8>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i16>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i32>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.f32>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.f64>, number>>,
  Assert<Equal<b.TypeOf<typeof test.shape.i64>, bigint>>,
  Assert<Equal<b.TypeOf<typeof test.shape.u64>, bigint>>,
  Assert<Equal<b.TypeOf<typeof test.shape.str>, string>>,
  Assert<Equal<b.TypeOf<typeof test.shape.array>, string[]>>,
]
