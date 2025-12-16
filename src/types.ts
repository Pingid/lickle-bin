import { Jit2Context, Ref } from './jit/index.js'

/** A buffer with a position pointer and shared DataView. */
export type Cursor = { buf: Uint8Array; view: DataView; pos: number; buffer: Buffer } // Buffer only exists in Node.js

export type Coder<T, C, S> = { write: (c: C, val: T) => void; read: (c: C) => T; size: (c: C, val: T) => S }
export type JitCoder<T> = Coder<Ref<T>, Jit2Context, Ref<number>>
export type RuntimeCoder<T> = Coder<T, Cursor, number>

export type Codec<T> = {
  name: string
  runtime: (opts: CompileOptions) => RuntimeCoder<T>
  jit: (opts: CompileOptions) => JitCoder<T>
}

export type FixedSize<T, N extends number = number> = Codec<T> & { size: N }

export const isFixedSize = <T>(codec: Codec<T>): codec is FixedSize<T> => 'size' in codec

export type BinCode<T, N extends number = number> = Codec<T> | FixedSize<T, N>

export type TypeOf<T> = T extends Codec<infer D> ? D : never

export type Model<T> = {
  measure: (value: T) => number
  encode: (value: T, buffer?: Uint8Array, offset?: number) => Uint8Array
  decode: (buffer: Uint8Array, offset?: number) => T
}

export type ListOptions = { varint?: boolean }

export type Target = 'node' | 'web' | 'bun'

export type CompileOptions = {
  /**
   * - 'node': Uses Buffer API (faster in Node). Returns Buffer instance.
   * - 'web': Uses DataView API. Returns Uint8Array.
   * @default 'node' if Buffer is defined, otherwise 'web'
   */
  target?: Target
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
