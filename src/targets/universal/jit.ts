import { Codec, codec } from '../../types.js'

import { bool as boolb } from '../browser/jit.js'
import { bool as booln } from '../node/jit.js'
export const bool = () => codec({ ...boolb(), ...booln() })

import { i8 as i8b } from '../browser/jit.js'
import { i8 as i8n } from '../node/jit.js'
export const i8 = () => codec({ ...i8b(), ...i8n() })

import { u8 as u8b } from '../browser/jit.js'
import { u8 as u8n } from '../node/jit.js'
export const u8 = () => codec({ ...u8b(), ...u8n() })

import { i16 as i16b } from '../browser/jit.js'
import { i16 as i16n } from '../node/jit.js'
export const i16 = (le?: boolean) => codec({ ...i16b(le), ...i16n(le) })

import { u16 as u16b } from '../browser/jit.js'
import { u16 as u16n } from '../node/jit.js'
export const u16 = (le?: boolean) => codec({ ...u16b(le), ...u16n(le) })

import { f16 as f16b } from '../browser/jit.js'
import { f16 as f16n } from '../node/jit.js'
export const f16 = (le?: boolean) => codec({ ...f16b(le), ...f16n(le) })

import { i32 as i32b } from '../browser/jit.js'
import { i32 as i32n } from '../node/jit.js'
export const i32 = (le?: boolean) => codec({ ...i32b(le), ...i32n(le) })

import { u32 as u32b } from '../browser/jit.js'
import { u32 as u32n } from '../node/jit.js'
export const u32 = (le?: boolean) => codec({ ...u32b(le), ...u32n(le) })

import { f32 as f32b } from '../browser/jit.js'
import { f32 as f32n } from '../node/jit.js'
export const f32 = (le?: boolean) => codec({ ...f32b(le), ...f32n(le) })

import { i64 as i64b } from '../browser/jit.js'
import { i64 as i64n } from '../node/jit.js'
export const i64 = (le?: boolean) => codec({ ...i64b(le), ...i64n(le) })

import { u64 as u64b } from '../browser/jit.js'
import { u64 as u64n } from '../node/jit.js'
export const u64 = (le?: boolean) => codec({ ...u64b(le), ...u64n(le) })

import { f64 as f64b } from '../browser/jit.js'
import { f64 as f64n } from '../node/jit.js'
export const f64 = (le?: boolean) => codec({ ...f64b(le), ...f64n(le) })

import { uint as uintb } from '../browser/jit.js'
import { uint as uintn } from '../node/jit.js'
export const uint = () => codec({ ...uintb(), ...uintn() })

import { StringOptions } from '../../codec/raw/str.js'
import { str as strb } from '../browser/jit.js'
import { str as strn } from '../node/jit.js'
export const str = (opts?: StringOptions) => codec({ ...strb(opts), ...strn(opts) })

import { bytes as bytesb } from '../browser/jit.js'
import { bytes as bytesn } from '../node/jit.js'
export const bytes = () => codec({ ...bytesb(), ...bytesn() })

import { ListOptions } from '../../codec/composite/list.js'
import { list as listb } from '../browser/jit.js'
import { list as listn } from '../node/jit.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ ...listb(inner, opts), ...listn(inner, opts) })

import { Option } from '../../codec/composite/option.js'
import { option as optionb } from '../browser/jit.js'
import { option as optionn } from '../node/jit.js'
export const option = <T>(inner: Codec<T>) => codec({ ...optionb(inner), ...optionn(inner) }) as Codec<Option<T>>

import { FixedSize } from '../../types.js'
import { FixedSizeStruct, Struct } from '../../codec/composite/struct.js'
import { struct as structb } from '../browser/jit.js'
import { struct as structn } from '../node/jit.js'
type StructFactory = {
  <S extends Record<string, FixedSize<any>>>(shape: S): FixedSizeStruct<S>
  <S extends Record<string, Codec<any>>>(shape: S): Struct<S>
}
export const struct: StructFactory = <S extends Record<string, Codec<any>>>(s: S) =>
  codec({ ...structb(s), ...structn(s) }) as any

import { FixedSizeTuple, Tuple } from '../../codec/composite/tuple.js'
import { tuple as tupleb } from '../browser/jit.js'
import { tuple as tuplen } from '../node/jit.js'
type TupleFactory = {
  <const S extends FixedSize<any>[]>(shape: S): FixedSizeTuple<S>
  <const S extends Codec<any>[]>(shape: S): Tuple<S>
}
export const tuple: TupleFactory = <const S extends Codec<any>[]>(s: S) =>
  codec({ ...tupleb(s), ...tuplen(s) }) as any
