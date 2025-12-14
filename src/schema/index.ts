import { ListOptions } from '../backend.js'

type BaseType<I, T extends string = string> = { $infer: I; tag: T }
type Sized<I, S extends number = number, T extends string = string> = BaseType<I, T> & { size: S }

export const isSized = <T extends Schema<any>>(type: T): type is T & { size: number } => 'size' in type

const type =
  <T extends string>(tag: T) =>
  <I>() =>
    ({ tag, $infer: null as I }) as BaseType<I, T>

const sized = <T extends string, S extends number, I = number>(tag: T, size: S) =>
  ({ tag, $infer: null as unknown as number, size }) as Sized<I, S, T>

const num =
  <T extends string, S extends number, I = number>(tag: T, size: S) =>
  (opts?: { le?: boolean }) =>
    ({ tag, $infer: null as unknown as number, size, ...opts }) as Sized<I, S, T> & { le?: boolean }

// ==========================================
// Primitive Types
// ==========================================
export type Bool = Sized<boolean, 1, 'bool'>
export const bool = (): Bool => sized('bool', 1)

// ==========================================
// 8-Bit
// ==========================================

export type I8 = Sized<number, 1, 'i8'>
export const i8 = (): I8 => sized('i8', 1)

export type U8 = Sized<number, 1, 'u8'>
export const u8 = (): U8 => sized('u8', 1)

// ==========================================
// 16-Bit
// ==========================================

export type I16 = Sized<number, 2, 'i16'> & { le?: boolean }
export const i16 = num<'i16', 2, number>('i16', 2)

export type U16 = Sized<number, 2, 'u16'> & { le?: boolean }
export const u16 = num<'u16', 2, number>('u16', 2)

export type F16 = Sized<number, 2, 'f16'> & { le?: boolean }
export const f16 = num<'f16', 2, number>('f16', 2)

// ==========================================
// 32-Bit
// ==========================================

export type I32 = Sized<number, 4, 'i32'> & { le?: boolean }
export const i32 = num<'i32', 4, number>('i32', 4)

export type U32 = Sized<number, 4, 'u32'> & { le?: boolean }
export const u32 = num<'u32', 4, number>('u32', 4)

export type F32 = Sized<number, 4, 'f32'> & { le?: boolean }
export const f32 = num<'f32', 4, number>('f32', 4)

// ==========================================
// 64-Bit
// ==========================================

export type I64 = Sized<bigint, 8, 'i64'> & { le?: boolean }
export const i64 = num<'i64', 8, bigint>('i64', 8)

export type U64 = Sized<bigint, 8, 'u64'> & { le?: boolean }
export const u64 = num<'u64', 8, bigint>('u64', 8)

export type F64 = Sized<number, 8, 'f64'> & { le?: boolean }
export const f64 = num<'f64', 8, number>('f64', 8)

// ==========================================
// String
// ==========================================

export type Str = BaseType<string, 'str'>
export const str = (): Str => type('str')<string>()

export type Bytes = BaseType<Uint8Array, 'bytes'>
export const bytes = (): Bytes => type('bytes')<Uint8Array>()

// ==========================================
// VarInt
// ==========================================

export type VarInt = BaseType<number, 'varint'>
export const varint = (): VarInt => type('varint')<number>()

// ==========================================
// Composite Types
// ==========================================

export type Struct<T> = {
  $infer: { [K in keyof T]: T[K] extends BaseType<infer I> ? I : never }
  shape: T
  tag: 'struct'
}

export type SizedStruct<T> = {
  $infer: { [K in keyof T]: T[K] extends Sized<infer I> ? I : never }
  shape: T
  tag: 'struct'
  size: number
}

export const struct: {
  <T extends Record<string, Sized<any, number, any>>>(shape: T): SizedStruct<T>
  <T extends Record<string, BaseType<any, any> | Sized<string, number, any>>>(shape: T): Struct<T>
} = <T extends Record<string, BaseType<any, any>>>(shape: T) => {
  const struct = {
    $infer: null as unknown as { [K in keyof T]: T[K]['$infer'] },
    shape: shape,
    tag: 'struct',
  }
  let size = 0
  for (const key in shape) {
    if (isSized(shape[key]!)) {
      size += shape[key].size
    } else {
      return struct as any
    }
  }
  return {
    ...struct,
    size,
  } as SizedStruct<T>
}

export type List<T> = {
  $infer: T extends Schema<any> ? T['$infer'][] : never
  item: T
  tag: 'list'
} & ListOptions

export const list = <T extends Schema<any>>(item: T, opts?: ListOptions) =>
  ({
    $infer: null as unknown as T['$infer'][],
    item: item,
    tag: 'list',
    ...opts,
  }) as List<T>
export const array = list

// Tuple implementation reusing struct
export type Tuple<T extends unknown[]> = {
  $infer: T
  items: Schema<any>[]
  tag: 'tuple'
  size?: number
}

export type SizedTuple<T extends unknown[]> = Tuple<T> & { size: number }

export const tuple: {
  <T extends Sized<any, number, any>[]>(...items: T): SizedTuple<T>
  <T extends Schema<any>[]>(...items: T): Tuple<T>
} = <T extends Schema<any>[]>(...items: T) => {
  let size = 0
  for (const item of items) {
    if (isSized(item)) {
      size += item.size
    } else return { items, tag: 'tuple', $infer: null } as any
  }
  return { items, tag: 'tuple', $infer: null as unknown as any, size }
}

export type Schema<T> =
  | Bool
  | I8
  | U8
  | I16
  | U16
  | I32
  | U32
  | I64
  | U64
  | F16
  | F32
  | F64
  | Str
  | Bytes
  | VarInt
  | Struct<T>
  | List<T>
  | Tuple<any>

export type TypeOf<T extends Schema<any>> = T['$infer']
