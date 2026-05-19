import { it } from 'vitest'
import * as b from '../src/index.js'

const test = b.struct({
  uint8: b.u8(),
  uint16: b.u16(),
  uint32: b.u32(),
  int8: b.i8(),
  int16: b.i16(),
  int32: b.i32(),
  float32: b.f32(),
  float64: b.f64(),
  bigInt64: b.i64(),
  bigUint64: b.u64(),

  utf8: b.utf8(),
  utf8Fixed: b.sized(b.rawUtf8(), 3),
  optional1: b.optional(b.utf8()),
  optional2: b.optional(b.utf8()),

  nullable1: b.nullable(b.utf8()),
  nullable2: b.nullable(b.utf8()),

  array: b.list(b.utf8()),
  tuple: b.tuple(b.u8(), b.u16(), b.u32()),
  struct: b.struct({ a: b.utf8(), b: b.utf8(), optional: b.optional(b.utf8()) }),
  partial: b.partial(b.struct({ a: b.utf8(), b: b.utf8(), optional: b.optional(b.utf8()) })),

  tagged: b.tagged('tag', [
    b.struct({ tag: b.literal('a'), a: b.utf8() }),
    b.struct({ tag: b.literal('b'), b: b.utf8() }),
  ]),
  overlay: b.overlay({
    a: b.struct({ tag: b.literal('a'), a: b.f32() }),
    b: b.struct({ tag: b.literal('b'), b: b.f64() }),
    s: b.sized(b.rawUtf8(), 2),
  }),

  json: b.json<{ a: string; b: number }>(),
  intersect: b.intersect(b.struct({ a: b.utf8() }), b.partial(b.struct({ b: b.utf8() }))),
})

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
  utf8: 'Some foo some bar',
  utf8Fixed: '123',
  optional2: '456',
  nullable1: null,
  nullable2: 'test',
  array: ['test', 'test2'],
  tuple: [1, 2, 3],
  struct: { b: 'bar', a: 'foo' },
  partial: { a: 'foo', optional: 'test' },
  tagged: { tag: 'a', a: 'foo' },
  overlay: { a: { tag: 'a', a: 10 } },
  json: { a: 'foo', b: 10 },
  intersect: { a: 'foo', b: 'bar' },
}

it('walk', () => {
  // const d = b.inspect(test, value)
  const bytes = b.encode(test, value)
  console.log(b.slots(test, bytes))
})
