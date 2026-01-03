import { Codec, codec } from '../../types.js'

import { BOOL_S, boolwr, boolww } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, wr: boolwr, ww: boolww })

import { I8_S, i8wr, i8ww } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, wr: i8wr(), ww: i8ww() })

import { U8_S, u8wr, u8ww } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, wr: u8wr(), ww: u8ww() })

import { I16_S, i16wr, i16ww } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, wr: i16wr(le), ww: i16ww(le) })

import { U16_S, u16wr, u16ww } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, wr: u16wr(le), ww: u16ww(le) })

import { F16_S, f16wr, f16ww } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, wr: f16wr(le), ww: f16ww(le) })

import { I32_S, i32wr, i32ww } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, wr: i32wr(le), ww: i32ww(le) })

import { U32_S, u32wr, u32ww } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, wr: u32wr(le), ww: u32ww(le) })

import { F32_S, f32wr, f32ww } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, wr: f32wr(le), ww: f32ww(le) })

import { I64_S, i64wr, i64ww } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, wr: i64wr(le), ww: i64ww(le) })

import { U64_S, u64wr, u64ww } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, wr: u64wr(le), ww: u64ww(le) })

import { F64_S, f64wr, f64ww } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, wr: f64wr(le), ww: f64ww(le) })

import { uints, uintwr, uintww } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', s: uints(), wr: uintwr(), ww: uintww() })

import { strs, strwr, strww, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) => codec({ name: 'str', s: strs(opts), wr: strwr(opts), ww: strww(opts) })

import { bytess, byteswr, bytesww } from '../../codec/raw/bytes.js'
export const bytes = () => codec({ name: 'bytes', s: bytess(), wr: byteswr(), ww: bytesww() })

import { lists, listwr, listww, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ name: 'list', s: lists(inner, opts), wr: listwr(inner, opts), ww: listww(inner, opts) })
