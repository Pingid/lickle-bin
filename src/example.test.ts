import { it, expect } from 'vitest'

import { BackendFamily } from './backend.js'
import { runtime } from './runtime/index.js'
import { jitt } from './jitt/index.js'
import { Schema, t, TypeOf } from './index.js'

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
})

it('should encode and decode a simple struct', () => {
  const value: TypeOf<typeof Sized> = {
    bool: false,
    i8: -1,
    u8: 2,
    i16: -3,
    u16: 4,
    i32: -6,
    u32: 7,
    i64: -9n,
    u64: 10n,
  }
  expect(Sized.size).toBeDefined()

  expect(encodeDecode(Sized, runtime, value)).toEqual(value)
  expect(encodeDecode(Sized, jitt, value)).toEqual(value)
})

const Floats = t.struct({
  f16: t.f16(),
  f32: t.f32(),
  f64: t.f64(),
})
it('should encode and decode a struct with floats', () => {
  const value: TypeOf<typeof Floats> = { f16: 5.1, f32: 8.1, f64: 11.1 }
  expect(Floats.size).toBeDefined()
  const decr = encodeDecode(Floats, runtime, value)
  expect(decr.f16).toBeCloseTo(value.f16)
  expect(decr.f32).toBeCloseTo(value.f32)
  const decr2 = encodeDecode(Floats, jitt, value)
  expect(decr2.f16).toBeCloseTo(value.f16)
  expect(decr2.f32).toBeCloseTo(value.f32)
})

const Unsized = t.struct({
  str: t.str(),
  list: t.list(t.str()),
})
it('should encode and decode a struct with unsized fields', () => {
  const value: TypeOf<typeof Unsized> = { str: 'hello', list: ['world'] }
  expect(encodeDecode(Unsized, runtime, value)).toEqual(value)
  expect(encodeDecode(Unsized, jitt, value)).toEqual(value)
})

const encodeDecode = (schema: Schema<any>, mode: BackendFamily, value: any) => {
  const model = t.compile(schema, { mode })
  return model.decode(model.encode(value))
}
