import { Codec, codec } from '../../types.js'

import { BOOL_S, booljwr, booljww } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, jwr: booljwr, jww: booljww })

import { I8_S, i8jwr, i8jww } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, jwr: i8jwr(), jww: i8jww() })

import { U8_S, u8jwr, u8jww } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, jwr: u8jwr(), jww: u8jww() })

import { I16_S, i16jwr, i16jww } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, jwr: i16jwr(le), jww: i16jww(le) })

import { U16_S, u16jwr, u16jww } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, jwr: u16jwr(le), jww: u16jww(le) })

import { F16_S, f16jwr, f16jww } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, jwr: f16jwr(le), jww: f16jww(le) })

import { I32_S, i32jwr, i32jww } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, jwr: i32jwr(le), jww: i32jww(le) })

import { U32_S, u32jwr, u32jww } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, jwr: u32jwr(le), jww: u32jww(le) })

import { F32_S, f32jwr, f32jww } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, jwr: f32jwr(le), jww: f32jww(le) })

import { I64_S, i64jwr, i64jww } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, jwr: i64jwr(le), jww: i64jww(le) })

import { U64_S, u64jwr, u64jww } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, jwr: u64jwr(le), jww: u64jww(le) })

import { F64_S, f64jwr, f64jww } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, jwr: f64jwr(le), jww: f64jww(le) })

import { uintjs, uintjwr, uintjww } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', js: uintjs(), jwr: uintjwr(), jww: uintjww() })

import { strjs, strjwr, strjww, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) =>
  codec({ name: 'str', js: strjs(opts), jwr: strjwr(opts), jww: strjww(opts) })

import { bytesjs, bytesjwr, bytesjww } from '../../codec/raw/bytes.js'
export const bytes = () => codec({ name: 'bytes', js: bytesjs(), jwr: bytesjwr(), jww: bytesjww() })

import { listjs, listjwr, listjww, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ name: 'list', js: listjs(inner, opts), jwr: listjwr(inner, opts), jww: listjww(inner, opts) })
