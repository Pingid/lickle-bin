import { describe, it, expect } from 'vitest'
import { BinCode } from '../types.js'
import { t } from '../index.js'

const encodeDecode = <T>(codec: BinCode<T>, val: T, mode: 'jit' | 'runtime' = 'jit') => {
  const model = t.compile(codec, { mode })
  const buf = model.encode(val)
  return model.decode(buf)
}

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
    varint: t.varint(),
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
      varint: 123,
    }

    expect(encodeDecode(Sized, value, 'runtime')).toEqual(value)
    expect(encodeDecode(Sized, value, 'jit')).toEqual(value)
  })

  const Complex = t.struct({
    name: t.str(),
    tags: t.list(t.str()),
    scores: t.list(t.u16(), { varint: true }),
    point: t.tuple([t.f32(), t.f32()]),
  })

  it('should encode and decode complex struct', () => {
    const value = {
      name: 'hello',
      tags: ['a', 'b'],
      point: [1.0, 2.0] as [number, number],
      scores: [1, 2, 3],
    }

    expect(encodeDecode(Complex, value, 'runtime')).toEqual(value)
    expect(encodeDecode(Complex, value, 'jit')).toEqual(value)
  })
})
