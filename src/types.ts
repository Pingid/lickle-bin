import { Gen } from './jit/index.js'

export type Read<T, C> = (c: C) => T
export type Reader<T, C> = (o: CompileOptions) => Read<T, C>

export type JitRead = (c: JitCursor) => Gen<{}, string>
export type JitReader = (o: CompileOptions) => JitRead

export type Write<T, C> = (c: C, val: T) => void
export type Writer<T, C> = (o: CompileOptions) => Write<T, C>

export type JitWrite = (c: JitCursor, val: string) => Gen<{}, void>
export type JitWriter = (o: CompileOptions) => JitWrite

export type Size<T, C> = (c: C, val: T) => number
export type Sizer<T, C> = (o: CompileOptions) => Size<T, C>

export type JitSize = (c: JitCursor, val: string) => Gen<{}, string>
export type JitSizer = (o: CompileOptions) => JitSize

export type Cursor = { buf: Uint8Array; view: DataView; buffer: Buffer; pos: number }

export type JitCursor = {
  buf: string
  offset: (n?: number) => string
  view: () => string
  buffer: () => string
  advance: (bytes: number | string) => void
  flush: () => void
}

export type WebRuntimeSizer<T> = { name: string; s: Sizer<T, Cursor> }
export type WebRuntimeReader<T> = WebRuntimeSizer<T> & { wr: Read<T, Cursor> }
export type WebRuntimeWriter<T> = WebRuntimeSizer<T> & { ww: Write<T, Cursor> }
export type WebRuntimeReaderWriter<T> = WebRuntimeSizer<T> & { wr: Read<T, Cursor>; ww: Write<T, Cursor> }

export type WebJitSizer = { name: string; js: JitSizer }
export type WebJitReader = WebJitSizer & { jwr: JitReader }
export type WebJitWriter = WebJitSizer & { jww: JitWriter }
export type WebJitReaderWriter = WebJitSizer & { jwr: JitReader; jww: JitWriter }

export type NodeRuntimeSizer<T> = { name: string; s: Sizer<T, Cursor> }
export type NodeRuntimeReader<T> = NodeRuntimeSizer<T> & { nr: Read<T, Cursor> }
export type NodeRuntimeWriter<T> = NodeRuntimeSizer<T> & { nw: Write<T, Cursor> }
export type NodeRuntimeReaderWriter<T> = NodeRuntimeSizer<T> & { nr: Read<T, Cursor>; nw: Write<T, Cursor> }

export type NodeJitSizer = { name: string; js: JitSizer }
export type NodeJitReader = NodeJitSizer & { jnr: JitReader }
export type NodeJitWriter = NodeJitSizer & { jnw: JitWriter }
export type NodeJitReaderWriter = NodeJitSizer & { jnr: JitReader; jnw: JitWriter }

export type Codec<T> = { name: string } & Partial<CodecImpls<T>>

export type CodecImpls<T> = {
  s: Sizer<T, Cursor>
  wr: Reader<T, Cursor> // Web Read
  ww: Writer<T, Cursor> // Web Write
  nr: Reader<T, Cursor> // Node Read
  nw: Writer<T, Cursor> // Node Write
  js: JitSizer // JIT Sizer
  jwr: JitReader // JIT Web Read
  jww: JitWriter // JIT Web Write
  jnr: JitReader // JIT Node Read
  jnw: JitWriter // JIT Node Write
}

export type TypeOf<T extends Codec<any>> = T extends Codec<infer A> ? A : never
export type FixedSize<T, N extends number = number> = Codec<T> & { size: N }

export type Model<T> = {
  measure: (value: T) => number
  encode: (value: T, buffer?: Uint8Array, offset?: number) => Uint8Array
  decode: (buffer: Uint8Array, offset?: number) => T
}

export const codec: <const C extends Codec<any>>(c: C) => C = (c) => ({
  ...(isFixedSize(c) ? fixed(c.size) : {}),
  ...c,
})

const fixed = (size: number): Pick<Codec<any>, 's' | 'js'> => ({
  s: () => () => size,
  js: () =>
    function* s() {
      return `${size}`
    },
})

export const isFixedSize = (c: Codec<any>): c is FixedSize<any> => 'size' in c && typeof (c as any).size === 'number'
export type CompileOptions = {
  target: 'node' | 'web'
  /**
   * False: 300 into a u8 silently wraps to 44. (Fast)
   * True: 300 into a u8 throws an Error. (Safe)
   * @default false
   */
  strictRange: boolean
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
  maxListLength: number
  /**
   * SECURITY: Max allowed bytes for a single String.
   * Prevents "Allocation failed" crashes.
   * @default 10GB
   */
  maxBytesLength: number
  /**
   * If true, enables detailed error paths (e.g. ".users[4].age").
   * heavily impacts performance.
   * @default false
   */
  debug: boolean
}
