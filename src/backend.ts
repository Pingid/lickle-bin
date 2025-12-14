export type Endian = 'le' | 'be'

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

  i16(endian?: Endian): Op<M, Ctx, K['Num']>
  u16(endian?: Endian): Op<M, Ctx, K['Num']>
  f16(endian?: Endian): Op<M, Ctx, K['Num']>

  i32(endian?: Endian): Op<M, Ctx, K['Num']>
  u32(endian?: Endian): Op<M, Ctx, K['Num']>
  f32(endian?: Endian): Op<M, Ctx, K['Num']>

  i64(endian?: Endian): Op<M, Ctx, K['BigNum']>
  u64(endian?: Endian): Op<M, Ctx, K['BigNum']>
  f64(endian?: Endian): Op<M, Ctx, K['Num']>

  str(): Op<M, Ctx, K['Str']>

  struct(shape: Record<string, Op<M, Ctx, any>>): Op<M, Ctx, any>
  list(inner: Op<M, Ctx, any>): Op<M, Ctx, any[]>

  wrap: WrappedFn<Ctx, M, any>
}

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

export type DecoderOptions = {
  /**
   * SAFETY: Check bounds before every read?
   * Disable for ~15-20% speedup on trusted data.
   * @default true
   */
  boundsCheck?: boolean

  /**
   * SECURITY: Max allowed elements in Arrays/Maps.
   * Prevents "Allocation failed" crashes.
   * @default 1_000_000
   */
  maxListLength?: number

  /**
   * SECURITY: Max allowed bytes for a single String.
   * @default 10 * 1024 * 1024 (10MB)
   */
  maxStringLength?: number

  /**
   * STRICTNESS: Throw if there are bytes left over after decoding?
   * @default false
   */
  strictEOF?: boolean
}

export const DEFAULT_DECODER_OPTIONS: Required<DecoderOptions> = {
  boundsCheck: true,
  maxListLength: 1_000_000,
  maxStringLength: 10 * 1024 * 1024,
  strictEOF: false,
}

export type EncoderOptions = {
  /**
   * MEMORY: How many bytes to allocate initially?
   * Setting this close to your average message size improves perf.
   * @default 512
   */
  initialBufferSize?: number

  /**
   * SAFETY: Max bytes the buffer is allowed to grow to.
   * @default 10 * 1024 * 1024 (10MB)
   */
  maxBufferSize?: number

  /**
   * INTEGRITY: Throw if a number doesn't fit in the target type?
   * e.g. writing 300 to a uint8.
   * - false: Silently wraps (300 -> 44) (Fastest)
   * - true: Throws Error (Safe)
   * @default false
   */
  strictRange?: boolean

  /**
   * EXECUTION: Check bounds before writing?
   * - Fixed Buffer: Throws Error
   * - Dynamic Buffer: Triggers Resize
   * @default true
   */
  boundsCheck?: boolean
}

export const DEFAULT_ENCODER_OPTIONS: Required<EncoderOptions> = {
  initialBufferSize: 512,
  maxBufferSize: 10 * 1024 * 1024,
  boundsCheck: true,
  strictRange: false,
}

export interface BackendFamily {
  name: string
  sizer: () => Backend<any, 'size', any>
  writer: (opts?: EncoderOptions) => Backend<any, 'write', any>
  reader: (opts?: DecoderOptions) => Backend<any, 'read', any>
}
