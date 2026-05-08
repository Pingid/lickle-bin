import { describe, it, expect } from 'vitest'
import { Codec, CompileOptions } from './types.js'
import * as t from './index.js'

const encodeDecode = <T>(codec: Codec<T>, val: T, opts: Partial<CompileOptions & { mode?: 'jit' | 'runtime' }>) => {
  const model = t.compile(codec, opts)
  const buf = model.encode(val)
  return model.decode(buf)
}

const assertEncodeDecode = <T>(codec: Codec<T>, val: T) => {
  expect(encodeDecode(codec, val, { mode: 'runtime', target: 'node' })).toEqual(val)
  expect(encodeDecode(codec, val, { mode: 'runtime', target: 'web' })).toEqual(val)
  expect(encodeDecode(codec, val, { mode: 'jit', target: 'node' })).toEqual(val)
  expect(encodeDecode(codec, val, { mode: 'jit', target: 'web' })).toEqual(val)
}

describe('primitive', () => {
  it('i8', () => assertEncodeDecode(t.i8(), -1))
  it('u8', () => assertEncodeDecode(t.u8(), 255))
  it('i16', () => assertEncodeDecode(t.i16(), -32768))
  it('u16', () => assertEncodeDecode(t.u16(), 65535))
  it('i32', () => assertEncodeDecode(t.i32(), -2147483648))
  it('u32', () => assertEncodeDecode(t.u32(), 4294967295))
  it('i64', () => assertEncodeDecode(t.i64(), -9223372036854775808n))
  it('u64', () => assertEncodeDecode(t.u64(), 18446744073709551615n))
  it('f16', () => assertEncodeDecode(t.f16(), 1.5))
  it('f32', () => assertEncodeDecode(t.f32(), 1.5))
  it('f64', () => assertEncodeDecode(t.f64(), 2.5))
  it('uint', () => assertEncodeDecode(t.uint(), 123))
})

describe('variabl', () => {
  it('str', () => assertEncodeDecode(t.str(), 'hello'))
  it('bytes', () => assertEncodeDecode(t.bytes(), new Uint8Array([1, 2, 3])))
})

describe('option', () => {
  it('present u32', () => assertEncodeDecode(t.option(t.u32()), 42))
  it('null u32', () => assertEncodeDecode(t.option(t.u32()), null))
  it('present str', () => assertEncodeDecode(t.option(t.str()), 'hi'))
  it('null str', () => assertEncodeDecode(t.option(t.str()), null))
  it('struct field', () =>
    assertEncodeDecode(t.struct({ a: t.option(t.str()), b: t.u8() }), { a: null, b: 7 }))
})

describe('regressions', () => {
  it('str with 2-byte varint length prefix round-trips', () => {
    const long = 'x'.repeat(200)
    assertEncodeDecode(t.struct({ s: t.str(), n: t.u8() }), { s: long, n: 9 })
  })
  it('str preceded by fixed-size field uses correct offset (>=128 bytes)', () => {
    // Reproduces Bug 2: u8 sets staticOffset=1, then str's inner-else branch
    // (written>=128) clobbered byte 0 because the cursor wasn't flushed.
    const long = 'x'.repeat(200)
    assertEncodeDecode(t.struct({ a: t.u8(), b: t.str() }), { a: 1, b: long })
    assertEncodeDecode(t.struct({ a: t.u32(), b: t.str() }), { a: 0xdeadbeef, b: long })
  })
  it('list writer rejects len > maxListLength', () => {
    const m = t.compile(t.list(t.u8()), { maxListLength: 2 })
    expect(() => m.encode([1, 2, 3])).toThrow(/exceeds max 2/)
  })
})

describe('composite fixed size', () => {
  it('list', () => assertEncodeDecode(t.list(t.u8()), [1, 2, 3]))
  it('tuple', () => assertEncodeDecode(t.tuple([t.u8(), t.u8()]), [1, 2]))
  it('struct', () => assertEncodeDecode(t.struct({ a: t.u8(), b: t.u8() }), { a: 1, b: 2 }))
})

describe('composite variable size', () => {
  it('list', () => assertEncodeDecode(t.list(t.str()), ['hello', 'world']))
  it('tuple', () => assertEncodeDecode(t.tuple([t.str()]), ['hello']))
  it('struct', () => assertEncodeDecode(t.struct({ a: t.str(), b: t.str() }), { a: 'hello', b: 'world' }))
})

describe('v2', () => {
  const Sized = t.struct({
    bool: t.bool(),
    i8: t.i8(),
    u8: t.u8(),
    i16: t.i16(),
    u16: t.u16(),
    i32: t.i32(),
    u32: t.u32(),
    i64: t.i64(),
    u64: t.u64(),
    f32: t.f32(),
    f64: t.f64(),
    uint: t.uint(),
  })

  it('should encode and decode a simple struct', () => {
    const value = {
      bool: true,
      i8: -1,
      u8: 2,
      i16: -3,
      u16: 4,
      i32: -6,
      u32: 7,
      i64: -9n,
      u64: 10n,
      f32: 1.5,
      f64: 2.5,
      uint: 123,
    }
    assertEncodeDecode(Sized, value)
  })

  const Complex = t.struct({
    name: t.str(),
    tags: t.list(t.str(), { length: t.u32() }),
    scores: t.list(t.u16(), { length: t.u32() }),
    point: t.tuple([t.f32(), t.f32()]),
  })

  it('should encode and decode complex struct', () => {
    const value = {
      name: 'hello',
      tags: ['a', 'b'],
      point: [1.0, 2.0] as [number, number],
      scores: [1, 2, 3],
    }
    assertEncodeDecode(Complex, value)
  })
})
