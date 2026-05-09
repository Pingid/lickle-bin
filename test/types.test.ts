import { it, expect } from 'vitest'

import * as b from '../src/index.js'

export const test = b.struct({
  uint8: b.uint8(),
  uint16: b.uint16(),
  uint32: b.uint32(),
  int8: b.int8(),
  int16: b.int16(),
  int32: b.int32(),
  float32: b.float32(),
  float64: b.float64(),
  bigInt64: b.bigInt64(),
  bigUint64: b.bigUint64(),
  bigInt64Num: b.bigInt64<10>({ cast: 'number' }),
  bigUint64Num: b.bigUint64({ cast: 'number' }),

  utf8: b.utf8(),
  utf8Fixed: b.utf8({ sized: 3 }),
  optional1: b.optional(b.utf8()),
  optional2: b.optional(b.utf8()),

  nullable1: b.nullable(b.utf8()),
  nullable2: b.nullable(b.utf8()),

  array: b.list(b.utf8()),
  tuple: b.tuple(b.uint8<1>(), b.uint16<2>(), b.uint32<3>()),
  struct: b.struct({ a: b.utf8(), b: b.utf8(), optional: b.optional(b.utf8()) }),
  partial: b.partial(b.struct({ a: b.utf8(), b: b.utf8(), optional: b.optional(b.utf8()) })),

  taggedUnion: b.tagged({
    one: b.struct({ type: b.uint8(), name: b.utf8() }),
    two: b.list(b.uint8()),
  }),

  descriminatedUnion: b.discriminated('tag', [
    b.struct({ tag: b.literal('a'), a: b.utf8() }),
    b.struct({ tag: b.literal('b'), b: b.utf8() }),
  ]),

  json: b.json<{ a: string; b: number }>(),
  intersection: b.intersection([b.struct({ a: b.utf8() }), b.partial(b.struct({ b: b.utf8() }))]),
})

it('should encode and decode', () => {
  const value: b.Decoded<typeof test> = {
    uint8: 10,
    uint16: 10,
    uint32: 10,
    int8: 10,
    int16: 10,
    int32: 10,
    float32: 10,
    float64: 10,
    bigInt64: 10n,
    bigUint64: 10n,
    bigInt64Num: 10,
    bigUint64Num: 10,
    utf8: 'Some foo some bar',
    utf8Fixed: '123',
    optional2: '456',
    nullable1: null,
    nullable2: 'test',
    array: ['test', 'test2'],
    tuple: [1, 2, 3],
    struct: { b: 'bar', a: 'foo' },
    partial: { a: 'foo', optional: 'test' },
    taggedUnion: ['two', [1]],
    descriminatedUnion: { tag: 'a', a: 'foo' },
    json: { a: 'foo', b: 10 },
    intersection: { a: 'foo', b: 'bar' },
  }
  const encoded = b.encode(test, value)
  const [decoded] = b.decode(test, encoded)
  expect(decoded).toEqual(value)
})

// it('should encode and decode with sized codecs', () => {
//   const l = b.imap(
//     b.uint32(),
//     (n) => n.toString(),
//     (n) => Number(n),
//   )
// })

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

export type EncodeTypeInferTests = [
  // Assert<Equal<b.Infer<typeof test>['encode'], Encode>>,

  Assert<Equal<b.Encodable<typeof test.shape.uint8>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.uint16>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.uint32>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.int8>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.int16>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.int32>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.float32>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.float64>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.bigInt64>, bigint>>,
  Assert<Equal<b.Encodable<typeof test.shape.bigUint64>, bigint>>,
  Assert<Equal<b.Encodable<typeof test.shape.bigInt64Num>, 10>>,
  Assert<Equal<b.Encodable<typeof test.shape.bigUint64Num>, number>>,
  Assert<Equal<b.Encodable<typeof test.shape.utf8>, string>>,
  Assert<Equal<b.Encodable<typeof test.shape.utf8Fixed>, string>>,
  Assert<Equal<b.Encodable<typeof test.shape.optional1>, string | undefined>>,
  Assert<Equal<b.Encodable<typeof test.shape.optional2>, string | undefined>>,
  Assert<Equal<b.Encodable<typeof test.shape.nullable1>, string | null>>,
  Assert<Equal<b.Encodable<typeof test.shape.nullable2>, string | null>>,
  Assert<Equal<b.Encodable<typeof test.shape.array>, string[]>>,
  Assert<Equal<b.Encodable<typeof test.shape.tuple>, [1, 2, 3]>>,
  Assert<Equal<b.Encodable<typeof test.shape.struct>, { a: string; b: string; optional?: string }>>,
  Assert<Equal<b.Encodable<typeof test.shape.partial>, { a?: string; b?: string; optional?: string }>>,
  Assert<
    Equal<b.Encodable<typeof test.shape.taggedUnion>, ['two', number[]] | ['one', { type: number; name: string }]>
  >,
  Assert<Equal<b.Encodable<typeof test.shape.descriminatedUnion>, { tag: 'a'; a: string } | { tag: 'b'; b: string }>>,
  Assert<Equal<b.Encodable<typeof test.shape.json>, { a: string; b: number }>>,
  Assert<Equal<b.Encodable<typeof test.shape.intersection>, { a: string; b?: string }>>,
]

export type DecodeTypeInferTests = [
  Assert<Equal<b.Decoded<typeof test.shape.uint8>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.uint16>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.uint32>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.int8>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.int16>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.int32>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.float32>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.float64>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.bigInt64>, bigint>>,
  Assert<Equal<b.Decoded<typeof test.shape.bigUint64>, bigint>>,
  Assert<Equal<b.Decoded<typeof test.shape.bigInt64Num>, 10>>,
  Assert<Equal<b.Decoded<typeof test.shape.bigUint64Num>, number>>,
  Assert<Equal<b.Decoded<typeof test.shape.utf8>, string>>,
  Assert<Equal<b.Decoded<typeof test.shape.utf8Fixed>, string>>,
  Assert<Equal<b.Decoded<typeof test.shape.optional1>, string | undefined>>,
  Assert<Equal<b.Decoded<typeof test.shape.optional2>, string | undefined>>,
  Assert<Equal<b.Decoded<typeof test.shape.nullable1>, string | null>>,
  Assert<Equal<b.Decoded<typeof test.shape.nullable2>, string | null>>,
  Assert<Equal<b.Decoded<typeof test.shape.array>, string[]>>,
  Assert<Equal<b.Decoded<typeof test.shape.tuple>, [1, 2, 3]>>,
  Assert<Equal<b.Decoded<typeof test.shape.struct>, { a: string; b: string; optional?: string }>>,
  Assert<Equal<b.Decoded<typeof test.shape.partial>, { a?: string; b?: string; optional?: string }>>,
  Assert<Equal<b.Decoded<typeof test.shape.taggedUnion>, ['two', number[]] | ['one', { type: number; name: string }]>>,
  Assert<Equal<b.Decoded<typeof test.shape.descriminatedUnion>, { tag: 'a'; a: string } | { tag: 'b'; b: string }>>,
  Assert<Equal<b.Decoded<typeof test.shape.json>, { a: string; b: number }>>,
  Assert<Equal<b.Decoded<typeof test.shape.intersection>, { a: string; b?: string }>>,
]
