import { Codec, codec } from '../../types.js'

import { BOOL_S, bool_node_jit_reader, bool_node_jit_writer } from '../../codec/primitive/bool.js'
export const bool = () => codec({ name: 'bool', size: BOOL_S, jnr: bool_node_jit_reader, jnw: bool_node_jit_writer })

import { I8_S, i8_node_jit_reader, i8_node_jit_writer } from '../../codec/primitive/i8.js'
export const i8 = () => codec({ name: 'i8', size: I8_S, jnr: i8_node_jit_reader(), jnw: i8_node_jit_writer() })

import { U8_S, u8_node_jit_reader, u8_node_jit_writer } from '../../codec/primitive/u8.js'
export const u8 = () => codec({ name: 'u8', size: U8_S, jnr: u8_node_jit_reader(), jnw: u8_node_jit_writer() })

import { I16_S, i16_node_jit_reader, i16_node_jit_writer } from '../../codec/primitive/i16.js'
export const i16 = (le?: boolean) => codec({ name: 'i16', size: I16_S, jnr: i16_node_jit_reader(le), jnw: i16_node_jit_writer(le) })

import { U16_S, u16_node_jit_reader, u16_node_jit_writer } from '../../codec/primitive/u16.js'
export const u16 = (le?: boolean) => codec({ name: 'u16', size: U16_S, jnr: u16_node_jit_reader(le), jnw: u16_node_jit_writer(le) })

import { F16_S, f16_node_jit_reader, f16_node_jit_writer } from '../../codec/primitive/f16.js'
export const f16 = (le?: boolean) => codec({ name: 'f16', size: F16_S, jnr: f16_node_jit_reader(le), jnw: f16_node_jit_writer(le) })

import { I32_S, i32_node_jit_reader, i32_node_jit_writer } from '../../codec/primitive/i32.js'
export const i32 = (le?: boolean) => codec({ name: 'i32', size: I32_S, jnr: i32_node_jit_reader(le), jnw: i32_node_jit_writer(le) })

import { U32_S, u32_node_jit_reader, u32_node_jit_writer } from '../../codec/primitive/u32.js'
export const u32 = (le?: boolean) => codec({ name: 'u32', size: U32_S, jnr: u32_node_jit_reader(le), jnw: u32_node_jit_writer(le) })

import { F32_S, f32_node_jit_reader, f32_node_jit_writer } from '../../codec/primitive/f32.js'
export const f32 = (le?: boolean) => codec({ name: 'f32', size: F32_S, jnr: f32_node_jit_reader(le), jnw: f32_node_jit_writer(le) })

import { I64_S, i64_node_jit_reader, i64_node_jit_writer } from '../../codec/primitive/i64.js'
export const i64 = (le?: boolean) => codec({ name: 'i64', size: I64_S, jnr: i64_node_jit_reader(le), jnw: i64_node_jit_writer(le) })

import { U64_S, u64_node_jit_reader, u64_node_jit_writer } from '../../codec/primitive/u64.js'
export const u64 = (le?: boolean) => codec({ name: 'u64', size: U64_S, jnr: u64_node_jit_reader(le), jnw: u64_node_jit_writer(le) })

import { F64_S, f64_node_jit_reader, f64_node_jit_writer } from '../../codec/primitive/f64.js'
export const f64 = (le?: boolean) => codec({ name: 'f64', size: F64_S, jnr: f64_node_jit_reader(le), jnw: f64_node_jit_writer(le) })

import { uint_node_jit_sizer, uint_node_jit_reader, uint_node_jit_writer } from '../../codec/primitive/uint.js'
export const uint = () => codec({ name: 'uint', js: uint_node_jit_sizer(), jnr: uint_node_jit_reader(), jnw: uint_node_jit_writer() })

import { str_node_jit_sizer, str_node_jit_reader, str_node_jit_writer, StringOptions } from '../../codec/raw/str.js'
export const str = (opts?: StringOptions) =>
  codec({ name: 'str', js: str_node_jit_sizer(opts), jnr: str_node_jit_reader(opts), jnw: str_node_jit_writer(opts) })

import { bytes_node_jit_sizer, bytes_node_jit_reader, bytes_node_jit_writer } from '../../codec/raw/bytes.js'
export const bytes = () => codec({ name: 'bytes', js: bytes_node_jit_sizer(), jnr: bytes_node_jit_reader(), jnw: bytes_node_jit_writer() })

import { list_node_jit_sizer, list_node_jit_reader, list_node_jit_writer, ListOptions } from '../../codec/composite/list.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ name: 'list', js: list_node_jit_sizer(inner, opts), jnr: list_node_jit_reader(inner, opts), jnw: list_node_jit_writer(inner, opts) })

import { FixedSize } from '../../types.js'
import {
  struct_node_jit_sizer,
  struct_node_jit_reader,
  struct_node_jit_writer,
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
    js: struct_node_jit_sizer(s),
    jnr: struct_node_jit_reader(s),
    jnw: struct_node_jit_writer(s),
  }) as any

import {
  option_node_jit_sizer,
  option_node_jit_reader,
  option_node_jit_writer,
  Option,
} from '../../codec/composite/option.js'
export const option = <T>(inner: Codec<T>) =>
  codec({
    name: 'option',
    js: option_node_jit_sizer(inner),
    jnr: option_node_jit_reader(inner),
    jnw: option_node_jit_writer(inner),
  }) as Codec<Option<T>>

import {
  tuple_node_jit_sizer,
  tuple_node_jit_reader,
  tuple_node_jit_writer,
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
    js: tuple_node_jit_sizer(s),
    jnr: tuple_node_jit_reader(s),
    jnw: tuple_node_jit_writer(s),
  }) as any
