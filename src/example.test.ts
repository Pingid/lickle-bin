import { it, expect } from 'vitest'

import { composeEncoder, composeDecoder } from './index.js'
import { BackendFamily } from './backend.js'
import { runtime } from './runtime/index.js'
import { jitt } from './jitt/index.js'
import * as b from './schema/index.js'

const Sized = b.struct({
  bool: b.bool(),
  i8: b.i8(),
  u8: b.u8(),
  i16: b.i16(),
  u16: b.u16(),
  i32: b.i32(),
  u32: b.u32(),
  i64: b.i64(),
  u64: b.u64(),
})

it('should encode and decode a simple struct', () => {
  const value: typeof Sized.$infer = {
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

const Floats = b.struct({
  f16: b.f16(),
  f32: b.f32(),
  f64: b.f64(),
})
it('should encode and decode a struct with floats', () => {
  const value: typeof Floats.$infer = { f16: 5.1, f32: 8.1, f64: 11.1 }
  expect(Floats.size).toBeDefined()
  const decr = encodeDecode(Floats, runtime, value)
  expect(decr.f16).toBeCloseTo(value.f16)
  expect(decr.f32).toBeCloseTo(value.f32)
  const decr2 = encodeDecode(Floats, jitt, value)
  expect(decr2.f16).toBeCloseTo(value.f16)
  expect(decr2.f32).toBeCloseTo(value.f32)
})

const Unsized = b.struct({
  str: b.str(),
  list: b.list(b.str()),
})
it('should encode and decode a struct with unsized fields', () => {
  const value: typeof Unsized.$infer = { str: 'hello', list: ['world'] }
  expect(encodeDecode(Unsized, runtime, value)).toEqual(value)
  expect(encodeDecode(Unsized, jitt, value)).toEqual(value)
})

const encodeDecode = (schema: b.Schema<any>, family: BackendFamily, value: any) => {
  const encoder = composeEncoder(schema, family)
  const decoder = composeDecoder(schema, family)
  const size = encoder.measure(value)
  const buffer = new Uint8Array(size)
  encoder.encode(value, buffer, 0)
  const decoded = decoder.decode(buffer)
  return decoded
}
