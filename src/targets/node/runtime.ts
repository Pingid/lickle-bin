import { Codec, codec } from '../../types.js'

import { BOOL_S, boolnr, boolnw } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, nr: boolnr, nw: boolnw })

import { I8_S, i8nr, i8nw } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, nr: i8nr(), nw: i8nw() })

import { U8_S, u8nr, u8nw } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, nr: u8nr(), nw: u8nw() })

import { I16_S, i16nr, i16nw } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, nr: i16nr(le), nw: i16nw(le) })

import { U16_S, u16nr, u16nw } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, nr: u16nr(le), nw: u16nw(le) })

import { F16_S, f16nr, f16nw } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, nr: f16nr(le), nw: f16nw(le) })

import { I32_S, i32nr, i32nw } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, nr: i32nr(le), nw: i32nw(le) })

import { U32_S, u32nr, u32nw } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, nr: u32nr(le), nw: u32nw(le) })

import { F32_S, f32nr, f32nw } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, nr: f32nr(le), nw: f32nw(le) })

import { I64_S, i64nr, i64nw } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, nr: i64nr(le), nw: i64nw(le) })

import { U64_S, u64nr, u64nw } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, nr: u64nr(le), nw: u64nw(le) })

import { F64_S, f64nr, f64nw } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, nr: f64nr(le), nw: f64nw(le) })

import { uints, uintnr, uintnw } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', s: uints(), nr: uintnr(), nw: uintnw() })

import { strs, strnr, strnw, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) => codec({ name: 'str', s: strs(opts), nr: strnr(opts), nw: strnw(opts) })

import { bytess, bytesnr, bytesnw } from '../../codec/raw/bytes.js'
export const bytes = () => codec({ name: 'bytes', s: bytess(), nr: bytesnr(), nw: bytesnw() })

import { lists, listnr, listnw, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ name: 'list', s: lists(inner, opts), nr: listnr(inner, opts), nw: listnw(inner, opts) })
