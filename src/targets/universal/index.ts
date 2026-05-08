import { Codec, codec } from '../../types.js'

import { bool as rbool } from './runtime.js'
import { bool as jbool } from './jit.js'
export const bool = () => codec({ ...jbool(), ...rbool() })

import { i8 as ri8 } from './runtime.js'
import { i8 as ji8 } from './jit.js'
export const i8 = () => codec({ ...ji8(), ...ri8() })

import { u8 as ru8 } from './runtime.js'
import { u8 as ju8 } from './jit.js'
export const u8 = () => codec({ ...ju8(), ...ru8() })

import { i16 as ri16 } from './runtime.js'
import { i16 as ji16 } from './jit.js'
export const i16 = (le?: boolean) => codec({ ...ji16(le), ...ri16(le) })

import { u16 as ru16 } from './runtime.js'
import { u16 as ju16 } from './jit.js'
export const u16 = (le?: boolean) => codec({ ...ju16(le), ...ru16(le) })

import { f16 as f16b } from '../browser/index.js'
import { f16 as f16n } from '../node/index.js'
export const f16 = (le?: boolean) => codec({ ...f16b(le), ...f16n(le) })

import { i32 as ri32 } from './runtime.js'
import { i32 as ji32 } from './jit.js'
export const i32 = (le?: boolean) => codec({ ...ji32(le), ...ri32(le) })

import { u32 as ru32 } from './runtime.js'
import { u32 as ju32 } from './jit.js'
export const u32 = (le?: boolean) => codec({ ...ju32(le), ...ru32(le) })

import { f32 as rf32 } from './runtime.js'
import { f32 as jf32 } from './jit.js'
export const f32 = (le?: boolean) => codec({ ...jf32(le), ...rf32(le) })

import { i64 as ri64 } from './runtime.js'
import { i64 as ji64 } from './jit.js'
export const i64 = (le?: boolean) => codec({ ...ji64(le), ...ri64(le) })

import { u64 as ru64 } from './runtime.js'
import { u64 as ju64 } from './jit.js'
export const u64 = (le?: boolean) => codec({ ...ju64(le), ...ru64(le) })

import { f64 as rf64 } from './runtime.js'
import { f64 as jf64 } from './jit.js'
export const f64 = (le?: boolean) => codec({ ...jf64(le), ...rf64(le) })

import { uint as ruint } from './runtime.js'
import { uint as juint } from './jit.js'
export const uint = () => codec({ ...juint(), ...ruint() })

import { StringOptions } from '../../codec/raw/str.js'
import { str as rstr } from './runtime.js'
import { str as jstr } from './jit.js'
export const str = (opts?: StringOptions) => codec({ ...jstr(opts), ...rstr(opts) })

import { bytes as rbytes } from './runtime.js'
import { bytes as jbytes } from './jit.js'
export const bytes = () => codec({ ...jbytes(), ...rbytes() })

import { ListOptions } from '../../codec/composite/list.js'
import { list as rlist } from './runtime.js'
import { list as jlist } from './jit.js'
export const list = <T>(inner: Codec<T>, opts: ListOptions = {}) =>
  codec({ ...jlist(inner, opts), ...rlist(inner, opts) })

import { Option } from '../../codec/composite/option.js'
import { option as optionb } from '../browser/index.js'
import { option as optionn } from '../node/index.js'
export const option = <T>(inner: Codec<T>) => codec({ ...optionb(inner), ...optionn(inner) }) as Codec<Option<T>>

import { FixedSize } from '../../types.js'
import { FixedSizeStruct, Struct } from '../../codec/composite/struct.js'
import { struct as structb } from '../browser/index.js'
import { struct as structn } from '../node/index.js'
type StructFactory = {
  <S extends Record<string, FixedSize<any>>>(shape: S): FixedSizeStruct<S>
  <S extends Record<string, Codec<any>>>(shape: S): Struct<S>
}
export const struct: StructFactory = <S extends Record<string, Codec<any>>>(s: S) =>
  codec({ ...structb(s), ...structn(s) }) as any

import { FixedSizeTuple, Tuple } from '../../codec/composite/tuple.js'
import { tuple as tupleb } from '../browser/index.js'
import { tuple as tuplen } from '../node/index.js'
type TupleFactory = {
  <const S extends FixedSize<any>[]>(shape: S): FixedSizeTuple<S>
  <const S extends Codec<any>[]>(shape: S): Tuple<S>
}
export const tuple: TupleFactory = <const S extends Codec<any>[]>(s: S) =>
  codec({ ...tupleb(s), ...tuplen(s) }) as any
