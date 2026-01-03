import { Codec, codec } from '../../types.js'

import { BOOL_S, booljnr, booljnw } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, jnr: booljnr, jnw: booljnw })

import { I8_S, i8jnr, i8jnw } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, jnr: i8jnr(), jnw: i8jnw() })

import { U8_S, u8jnr, u8jnw } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, jnr: u8jnr(), jnw: u8jnw() })

import { I16_S, i16jnr, i16jnw } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, jnr: i16jnr(le), jnw: i16jnw(le) })

import { U16_S, u16jnr, u16jnw } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, jnr: u16jnr(le), jnw: u16jnw(le) })

import { F16_S, f16jnr, f16jnw } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, jnr: f16jnr(le), jnw: f16jnw(le) })

import { I32_S, i32jnr, i32jnw } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, jnr: i32jnr(le), jnw: i32jnw(le) })

import { U32_S, u32jnr, u32jnw } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, jnr: u32jnr(le), jnw: u32jnw(le) })

import { F32_S, f32jnr, f32jnw } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, jnr: f32jnr(le), jnw: f32jnw(le) })

import { I64_S, i64jnr, i64jnw } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, jnr: i64jnr(le), jnw: i64jnw(le) })

import { U64_S, u64jnr, u64jnw } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, jnr: u64jnr(le), jnw: u64jnw(le) })

import { F64_S, f64jnr, f64jnw } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, jnr: f64jnr(le), jnw: f64jnw(le) })

import { uintjs, uintjnr, uintjnw } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', js: uintjs(), jnr: uintjnr(), jnw: uintjnw() })

import { strjs, strjnr, strjnw, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) =>
  codec({ name: 'str', js: strjs(opts), jnr: strjnr(opts), jnw: strjnw(opts) })

import { bytesjs, bytesjnr, bytesjnw } from '../../codec/raw/bytes.js'
export const bytes = () => codec({ name: 'bytes', js: bytesjs(), jnr: bytesjnr(), jnw: bytesjnw() })

import { listjs, listjnr, listjnw, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ name: 'list', js: listjs(inner, opts), jnr: listjnr(inner, opts), jnw: listjnw(inner, opts) })
