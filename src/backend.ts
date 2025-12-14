export interface Kernel {
  Num: unknown
  BigNum: unknown
  Str: unknown
  Bytes: unknown
  Bool: unknown
  Buffer: unknown
}

export interface Backend<Ctx, M extends Mode, K extends Kernel> {
  readonly mode: M

  bool(): Op<M, Ctx, K['Bool']>

  i8(): Op<M, Ctx, K['Num']>
  u8(): Op<M, Ctx, K['Num']>

  i16(le?: boolean): Op<M, Ctx, K['Num']>
  u16(le?: boolean): Op<M, Ctx, K['Num']>
  f16(le?: boolean): Op<M, Ctx, K['Num']>

  i32(le?: boolean): Op<M, Ctx, K['Num']>
  u32(le?: boolean): Op<M, Ctx, K['Num']>
  f32(le?: boolean): Op<M, Ctx, K['Num']>

  i64(le?: boolean): Op<M, Ctx, K['BigNum']>
  u64(le?: boolean): Op<M, Ctx, K['BigNum']>
  f64(le?: boolean): Op<M, Ctx, K['Num']>

  varint(): Op<M, Ctx, K['Num']>

  str(): Op<M, Ctx, K['Str']>
  bytes(): Op<M, Ctx, K['Bytes']>

  struct(shape: Record<string, Op<M, Ctx, any>>): Op<M, Ctx, any>
  tuple(items: Op<M, Ctx, any>[]): Op<M, Ctx, any>
  list(inner: Op<M, Ctx, any>, opts?: ListOptions): Op<M, Ctx, any[]>

  wrap: WrappedFn<Ctx, M, any>
}

export type ListOptions = { varint?: boolean }

export type Mode = 'read' | 'write' | 'size'

type WrappedFn<Ctx, M extends Mode, T> = M extends 'write'
  ? (cb: Op<M, Ctx, T>) => (val: T, buf: Uint8Array, offset: number) => number
  : M extends 'read'
    ? (cb: Op<M, Ctx, T>) => (buf: Uint8Array, offset: number) => T
    : M extends 'size'
      ? (cb: Op<M, Ctx, T>) => (val: T) => number
      : never

export type Op<M extends Mode, Ctx, T> = M extends 'read'
  ? (c: Ctx) => T
  : M extends 'write'
    ? (c: Ctx, v: T) => void
    : M extends 'size'
      ? (c: Ctx, v: T) => Ctx extends void ? number : void
      : never

export type Wrap<M extends Mode, T> = M extends 'read'
  ? (buf: Uint8Array) => T
  : M extends 'write'
    ? (val: T) => Uint8Array
    : M extends 'size'
      ? (val: T) => number
      : never

export type EncoderOptions = {
  /**
   * False: 300 into a u8 silently wraps to 44. (Fast)
   * True: 300 into a u8 throws an Error. (Safe)
   * @default false
   */
  strictRange?: boolean
  /**
   * If true, enables detailed error paths (e.g. ".users[4].age").
   * heavily impacts performance.
   * @default false
   */
  debug?: boolean
}

export const DEFAULT_ENCODER_OPTIONS: EncoderOptions = {
  strictRange: false,
}

export type DecoderOptions = {
  /**
   * SECURITY: Max allowed elements in Arrays/Maps.
   * Prevents "Allocation failed" crashes.
   * @default 1_000_000
   */
  maxListLength?: number
  /**
   * SECURITY: Max allowed bytes for a single String.
   * Prevents "Allocation failed" crashes.
   * @default 10GB
   */
  maxBytesLength?: number
  /**
   * If true, enables detailed error paths (e.g. ".users[4].age").
   * heavily impacts performance.
   * @default false
   */
  debug?: boolean
}

export const DEFAULT_DECODER_OPTIONS: DecoderOptions = {
  maxListLength: 1_000_000,
  maxBytesLength: 10 * 1024 * 1024 * 1024,
  debug: false,
}

export interface BackendFamily {
  name: string
  sizer: () => Backend<any, 'size', any>
  writer: (opts?: EncoderOptions) => Backend<any, 'write', any>
  reader: (opts?: DecoderOptions) => Backend<any, 'read', any>
}
