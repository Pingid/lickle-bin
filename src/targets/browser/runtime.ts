import { Codec, codec } from '../../types.js'

import { BOOL_S, bool_web_reader, bool_web_writer } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, wr: bool_web_reader, ww: bool_web_writer })

import { I8_S, i8_web_reader, i8_web_writer } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, wr: i8_web_reader(), ww: i8_web_writer() })

import { U8_S, u8_web_reader, u8_web_writer } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, wr: u8_web_reader(), ww: u8_web_writer() })

import { I16_S, i16_web_reader, i16_web_writer } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, wr: i16_web_reader(le), ww: i16_web_writer(le) })

import { U16_S, u16_web_reader, u16_web_writer } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, wr: u16_web_reader(le), ww: u16_web_writer(le) })

import { F16_S, f16_web_reader, f16_web_writer } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, wr: f16_web_reader(le), ww: f16_web_writer(le) })

import { I32_S, i32_web_reader, i32_web_writer } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, wr: i32_web_reader(le), ww: i32_web_writer(le) })

import { U32_S, u32_web_reader, u32_web_writer } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, wr: u32_web_reader(le), ww: u32_web_writer(le) })

import { F32_S, f32_web_reader, f32_web_writer } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, wr: f32_web_reader(le), ww: f32_web_writer(le) })

import { I64_S, i64_web_reader, i64_web_writer } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, wr: i64_web_reader(le), ww: i64_web_writer(le) })

import { U64_S, u64_web_reader, u64_web_writer } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, wr: u64_web_reader(le), ww: u64_web_writer(le) })

import { F64_S, f64_web_reader, f64_web_writer } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, wr: f64_web_reader(le), ww: f64_web_writer(le) })

import { uint_web_sizer, uint_web_reader, uint_web_writer } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', s: uint_web_sizer(), wr: uint_web_reader(), ww: uint_web_writer() })

import { str_web_sizer, str_web_reader, str_web_writer, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) =>
  codec({ name: 'str', s: str_web_sizer(opts), wr: str_web_reader(opts), ww: str_web_writer(opts) })

import { bytes_web_sizer, bytes_web_reader, bytes_web_writer } from '../../codec/raw/bytes.js'
export const bytes = () =>
  codec({ name: 'bytes', s: bytes_web_sizer(), wr: bytes_web_reader(), ww: bytes_web_writer() })

import { list_web_sizer, list_web_reader, list_web_writer, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({
    name: 'list',
    s: list_web_sizer(inner, opts),
    wr: list_web_reader(inner, opts),
    ww: list_web_writer(inner, opts),
  })

import { FixedSize } from '../../types.js'
import {
  struct_web_sizer,
  struct_web_reader,
  struct_web_writer,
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
    s: struct_web_sizer(s),
    wr: struct_web_reader(s),
    ww: struct_web_writer(s),
  }) as any

import { option_web_sizer, option_web_reader, option_web_writer, Option } from '../../codec/composite/option.js'
export const option = <T>(inner: Codec<T>) =>
  codec({ name: 'option', s: option_web_sizer(inner), wr: option_web_reader(inner), ww: option_web_writer(inner) }) as Codec<Option<T>>

import { tuple_web_sizer, tuple_web_reader, tuple_web_writer, FixedSizeTuple, Tuple } from '../../codec/composite/tuple.js'
type TupleFactory = {
  <const S extends FixedSize<any>[]>(shape: S): FixedSizeTuple<S>
  <const S extends Codec<any>[]>(shape: S): Tuple<S>
}
export const tuple: TupleFactory = <const S extends Codec<any>[]>(s: S) =>
  codec({
    name: 'tuple',
    s: tuple_web_sizer(s),
    wr: tuple_web_reader(s),
    ww: tuple_web_writer(s),
  }) as any
