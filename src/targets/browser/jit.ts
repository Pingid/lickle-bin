import { Codec, codec } from '../../types.js'

import { BOOL_S, bool_web_jit_reader, bool_web_jit_writer } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, jwr: bool_web_jit_reader, jww: bool_web_jit_writer })

import { I8_S, i8_web_jit_reader, i8_web_jit_writer } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, jwr: i8_web_jit_reader(), jww: i8_web_jit_writer() })

import { U8_S, u8_web_jit_reader, u8_web_jit_writer } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, jwr: u8_web_jit_reader(), jww: u8_web_jit_writer() })

import { I16_S, i16_web_jit_reader, i16_web_jit_writer } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) =>
  codec({ name: 'i16', size: I16_S, jwr: i16_web_jit_reader(le), jww: i16_web_jit_writer(le) })

import { U16_S, u16_web_jit_reader, u16_web_jit_writer } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) =>
  codec({ name: 'u16', size: U16_S, jwr: u16_web_jit_reader(le), jww: u16_web_jit_writer(le) })

import { F16_S, f16_web_jit_reader, f16_web_jit_writer } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) =>
  codec({ name: 'f16', size: F16_S, jwr: f16_web_jit_reader(le), jww: f16_web_jit_writer(le) })

import { I32_S, i32_web_jit_reader, i32_web_jit_writer } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) =>
  codec({ name: 'i32', size: I32_S, jwr: i32_web_jit_reader(le), jww: i32_web_jit_writer(le) })

import { U32_S, u32_web_jit_reader, u32_web_jit_writer } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) =>
  codec({ name: 'u32', size: U32_S, jwr: u32_web_jit_reader(le), jww: u32_web_jit_writer(le) })

import { F32_S, f32_web_jit_reader, f32_web_jit_writer } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) =>
  codec({ name: 'f32', size: F32_S, jwr: f32_web_jit_reader(le), jww: f32_web_jit_writer(le) })

import { I64_S, i64_web_jit_reader, i64_web_jit_writer } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) =>
  codec({ name: 'i64', size: I64_S, jwr: i64_web_jit_reader(le), jww: i64_web_jit_writer(le) })

import { U64_S, u64_web_jit_reader, u64_web_jit_writer } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) =>
  codec({ name: 'u64', size: U64_S, jwr: u64_web_jit_reader(le), jww: u64_web_jit_writer(le) })

import { F64_S, f64_web_jit_reader, f64_web_jit_writer } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) =>
  codec({ name: 'f64', size: F64_S, jwr: f64_web_jit_reader(le), jww: f64_web_jit_writer(le) })

import { uint_web_jit_sizer, uint_web_jit_reader, uint_web_jit_writer } from '../../codec/primitive/uint.js'
export const uint = () =>
  codec({ name: 'uint', js: uint_web_jit_sizer(), jwr: uint_web_jit_reader(), jww: uint_web_jit_writer() })

import { str_web_jit_sizer, str_web_jit_reader, str_web_jit_writer, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) =>
  codec({ name: 'str', js: str_web_jit_sizer(opts), jwr: str_web_jit_reader(opts), jww: str_web_jit_writer(opts) })

import { bytes_web_jit_sizer, bytes_web_jit_reader, bytes_web_jit_writer } from '../../codec/raw/bytes.js'
export const bytes = () =>
  codec({ name: 'bytes', js: bytes_web_jit_sizer(), jwr: bytes_web_jit_reader(), jww: bytes_web_jit_writer() })

import {
  list_web_jit_sizer,
  list_web_jit_reader,
  list_web_jit_writer,
  ListOptions,
} from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({
    name: 'list',
    js: list_web_jit_sizer(inner, opts),
    jwr: list_web_jit_reader(inner, opts),
    jww: list_web_jit_writer(inner, opts),
  })

import { FixedSize } from '../../types.js'
import {
  struct_web_jit_sizer,
  struct_web_jit_reader,
  struct_web_jit_writer,
  FixedSizeStruct,
  Struct,
} from '../../codec/composite/struct.js'
type StructFactory = {
  <S extends Record<string, FixedSize<any>>>(shape: S): FixedSizeStruct<S>
  <S extends Record<string, Codec<any>>>(shape: S): Struct<S>
}
export const struct: StructFactory = <S extends Record<string, Codec<any>>>(s: S) =>
  codec({
    name: 'struct',
    js: struct_web_jit_sizer(s),
    jwr: struct_web_jit_reader(s),
    jww: struct_web_jit_writer(s),
  }) as any

import {
  option_web_jit_sizer,
  option_web_jit_reader,
  option_web_jit_writer,
  Option,
} from '../../codec/composite/option.js'
export const option = <T>(inner: Codec<T>) =>
  codec({
    name: 'option',
    js: option_web_jit_sizer(inner),
    jwr: option_web_jit_reader(inner),
    jww: option_web_jit_writer(inner),
  }) as Codec<Option<T>>

import {
  tuple_web_jit_sizer,
  tuple_web_jit_reader,
  tuple_web_jit_writer,
  FixedSizeTuple,
  Tuple,
} from '../../codec/composite/tuple.js'
type TupleFactory = {
  <const S extends FixedSize<any>[]>(shape: S): FixedSizeTuple<S>
  <const S extends Codec<any>[]>(shape: S): Tuple<S>
}
export const tuple: TupleFactory = <const S extends Codec<any>[]>(s: S) =>
  codec({
    name: 'tuple',
    js: tuple_web_jit_sizer(s),
    jwr: tuple_web_jit_reader(s),
    jww: tuple_web_jit_writer(s),
  }) as any
