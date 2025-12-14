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
  type Encode = b.Infer<typeof test>['encode']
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
  const encoded = b.encode(test, value)
  const decoded = b.decode(test, encoded)
  expect(decoded).toEqual(value)
})

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

export type EncodeTypeInferTests = [
  Assert<Equal<b.Infer<typeof test.shape.u8>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.u16>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.u32>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i8>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i16>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i32>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.f32>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.f64>['encode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i64>['encode'], bigint>>,
  Assert<Equal<b.Infer<typeof test.shape.u64>['encode'], bigint>>,
  Assert<Equal<b.Infer<typeof test.shape.str>['encode'], string>>,
  // Assert<Equal<b.Infer<typeof test.shape.utf8Fixed>['encode'], string>>,
  // Assert<Equal<b.Infer<typeof test.shape.optional1>['encode'], string | undefined>>,
  // Assert<Equal<b.Infer<typeof test.shape.optional2>['encode'], string | undefined>>,
  // Assert<Equal<b.Infer<typeof test.shape.nullable1>['encode'], string | null>>,
  // Assert<Equal<b.Infer<typeof test.shape.nullable2>['encode'], string | null>>,
  Assert<Equal<b.Infer<typeof test.shape.array>['encode'], string[]>>,
  // Assert<Equal<b.Infer<typeof test.shape.tuple>['encode'], [number, number, number]>>,
  // Assert<Equal<b.Infer<typeof test.shape.struct>['encode'], { a: string; b: string; optional?: string }>>,
  // Assert<Equal<b.Infer<typeof test.shape.partial>['encode'], { a?: string; b?: string; optional?: string }>>,
  // Assert<
  //   Equal<
  //     b.Infer<typeof test.shape.taggedUnion>['encode'],
  //     ['two', number[]] | ['one', { type: number; name: string }]
  //   >
  // >,
  // Assert<
  //   Equal<b.Infer<typeof test.shape.discriminatedUnion>['encode'], { tag: 'a'; a: string } | { tag: 'b'; b: string }>
  // >,
  // Assert<Equal<b.Infer<typeof test.shape.json>['encode'], { a: string; b: number }>>,
  // Assert<Equal<b.Infer<typeof test.shape.intersection>['encode'], { a: string; b?: string }>>,
]

export type DecodeTypeInferTests = [
  Assert<Equal<b.Infer<typeof test.shape.u8>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.u16>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.u32>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i8>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i16>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i32>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.f32>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.f64>['decode'], number>>,
  Assert<Equal<b.Infer<typeof test.shape.i64>['decode'], bigint>>,
  Assert<Equal<b.Infer<typeof test.shape.u64>['decode'], bigint>>,
  Assert<Equal<b.Infer<typeof test.shape.str>['decode'], string>>,
  // Assert<Equal<b.Infer<typeof test.shape.utf8Fixed>['decode'], string>>,
  // Assert<Equal<b.Infer<typeof test.shape.optional1>['decode'], string | undefined>>,
  // Assert<Equal<b.Infer<typeof test.shape.optional2>['decode'], string | undefined>>,
  // Assert<Equal<b.Infer<typeof test.shape.nullable1>['decode'], string | null>>,
  // Assert<Equal<b.Infer<typeof test.shape.nullable2>['decode'], string | null>>,
  Assert<Equal<b.Infer<typeof test.shape.array>['decode'], string[]>>,
  // Assert<Equal<b.Infer<typeof test.shape.tuple>['decode'], [number, number, number]>>,
  // Assert<Equal<b.Infer<typeof test.shape.struct>['decode'], { a: string; b: string; optional?: string }>>,
  // Assert<Equal<b.Infer<typeof test.shape.partial>['decode'], { a?: string; b?: string; optional?: string }>>,
  // Assert<
  //   Equal<
  //     b.Infer<typeof test.shape.taggedUnion>['decode'],
  //     ['two', number[]] | ['one', { type: number; name: string }]
  //   >
  // >,
  // Assert<
  //   Equal<b.Infer<typeof test.shape.discriminatedUnion>['decode'], { tag: 'a'; a: string } | { tag: 'b'; b: string }>
  // >,
  // Assert<Equal<b.Infer<typeof test.shape.json>['decode'], { a: string; b: number }>>,
  // Assert<Equal<b.Infer<typeof test.shape.intersection>['decode'], { a: string; b?: string }>>,
]
