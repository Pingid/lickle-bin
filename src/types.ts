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

export type RuntimeCursor = {
  buf: Uint8Array
  pos: number
  // Only exists in the browser
  view: DataView
  // Only exists in Node.js
  buffer: Buffer
}

export type JitCursor = {
  buf: string
  offset: (n?: number) => string
  view: () => string
  buffer: () => string
  advance: (bytes: number | string) => void
  flush: () => void
}

export type CodecImpls<T> = {
  s: Sizer<T, RuntimeCursor>
  wr: Reader<T, RuntimeCursor> // Web Read
  ww: Writer<T, RuntimeCursor> // Web Write
  nr: Reader<T, RuntimeCursor> // Node Read
  nw: Writer<T, RuntimeCursor> // Node Write
  js: JitSizer // JIT Sizer
  jwr: JitReader // JIT Web Read
  jww: JitWriter // JIT Web Write
  jnr: JitReader // JIT Node Read
  jnw: JitWriter // JIT Node Write
}

export type Codec<T> = { name: string } & Partial<CodecImpls<T>>
export type FixedSize<T, N extends number = number> = Codec<T> & { size: N }

export type TypeOf<T extends Codec<any>> = T extends Codec<infer A> ? A : never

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
