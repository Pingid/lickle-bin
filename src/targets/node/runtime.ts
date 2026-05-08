import { Codec, codec } from '../../types.js'

import { BOOL_S, bool_node_reader, bool_node_writer } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, nr: bool_node_reader, nw: bool_node_writer })

import { I8_S, i8_node_reader, i8_node_writer } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, nr: i8_node_reader(), nw: i8_node_writer() })

import { U8_S, u8_node_reader, u8_node_writer } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, nr: u8_node_reader(), nw: u8_node_writer() })

import { I16_S, i16_node_reader, i16_node_writer } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, nr: i16_node_reader(le), nw: i16_node_writer(le) })

import { U16_S, u16_node_reader, u16_node_writer } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, nr: u16_node_reader(le), nw: u16_node_writer(le) })

import { F16_S, f16_node_reader, f16_node_writer } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, nr: f16_node_reader(le), nw: f16_node_writer(le) })

import { I32_S, i32_node_reader, i32_node_writer } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, nr: i32_node_reader(le), nw: i32_node_writer(le) })

import { U32_S, u32_node_reader, u32_node_writer } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, nr: u32_node_reader(le), nw: u32_node_writer(le) })

import { F32_S, f32_node_reader, f32_node_writer } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, nr: f32_node_reader(le), nw: f32_node_writer(le) })

import { I64_S, i64_node_reader, i64_node_writer } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, nr: i64_node_reader(le), nw: i64_node_writer(le) })

import { U64_S, u64_node_reader, u64_node_writer } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, nr: u64_node_reader(le), nw: u64_node_writer(le) })

import { F64_S, f64_node_reader, f64_node_writer } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, nr: f64_node_reader(le), nw: f64_node_writer(le) })

import { uint_node_sizer, uint_node_reader, uint_node_writer } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', s: uint_node_sizer(), nr: uint_node_reader(), nw: uint_node_writer() })

import { str_node_sizer, str_node_reader, str_node_writer, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) => codec({ name: 'str', s: str_node_sizer(opts), nr: str_node_reader(opts), nw: str_node_writer(opts) })

import { bytes_node_sizer, bytes_node_reader, bytes_node_writer } from '../../codec/raw/bytes.js'
export const bytes = () => codec({ name: 'bytes', s: bytes_node_sizer(), nr: bytes_node_reader(), nw: bytes_node_writer() })

import { list_node_sizer, list_node_reader, list_node_writer, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ name: 'list', s: list_node_sizer(inner, opts), nr: list_node_reader(inner, opts), nw: list_node_writer(inner, opts) })

import { FixedSize } from '../../types.js'
import {
  struct_node_sizer,
  struct_node_reader,
  struct_node_writer,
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
    s: struct_node_sizer(s),
    nr: struct_node_reader(s),
    nw: struct_node_writer(s),
  }) as any

import { option_node_sizer, option_node_reader, option_node_writer, Option } from '../../codec/composite/option.js'
export const option = <T>(inner: Codec<T>) =>
  codec({ name: 'option', s: option_node_sizer(inner), nr: option_node_reader(inner), nw: option_node_writer(inner) }) as Codec<Option<T>>

import { tuple_node_sizer, tuple_node_reader, tuple_node_writer, FixedSizeTuple, Tuple } from '../../codec/composite/tuple.js'
type TupleFactory = {
  <const S extends FixedSize<any>[]>(shape: S): FixedSizeTuple<S>
  <const S extends Codec<any>[]>(shape: S): Tuple<S>
}
export const tuple: TupleFactory = <const S extends Codec<any>[]>(s: S) =>
  codec({
    name: 'tuple',
    s: tuple_node_sizer(s),
    nr: tuple_node_reader(s),
    nw: tuple_node_writer(s),
  }) as any
