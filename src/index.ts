import { BackendFamily, DecoderOptions, EncoderOptions } from './backend.js'
import { BinError, ErrorCode, fail } from './error.js'
import { compile as compileOp } from './compiler.js'
import { isSized, Schema } from './schema/index.js'
import { Decoder, Encoder } from './types.js'
import { jitt } from './jitt/index.js'
import * as s from './schema/index.js'

// Export internal parts for advanced usage if needed
export { runtime } from './runtime/index.js'
export { jitt } from './jitt/index.js'
export * from './schema/index.js'
export * from './types.js'

export type CompileOptions = {
  /**
   * Selection of the backend strategy.
   * - 'jit': Generates highly optimized code using `new Function`. (Fastest)
   * - 'runtime': Uses a safe interpreter. (Slower, CSP-Safe)
   * @default 'jit'
   */
  mode?: BackendFamily
} & DecoderOptions &
  EncoderOptions

/**
 * Compiled Model interface.
 * Holds the schema and the executable encode/decode methods.
 */
export interface Model<T> {
  schema: Schema<T>
  encode(value: T, target?: Uint8Array, offset?: number): Uint8Array
  decode(buffer: Uint8Array, offset?: number): T
  measure(value: T): number
}

/**
 * Compiles a Schema into an executable Model.
 * This performs the "heavy lifting" of generating read/write functions once.
 */
export const compile = <S extends Schema<any>>(schema: S, options: CompileOptions = {}): Model<S['$infer']> => {
  const family = options.mode ?? jitt

  const encoder = composeEncoder(schema, family, options)
  const decoder = composeDecoder(schema, family, options)

  return {
    schema: schema as Schema<S['$infer']>,
    measure: encoder.measure,
    encode: (value, target, offset = 0) => {
      if (target) {
        encoder.encode(value, target, offset)
        return target
      }
      // Zero-Copy-ish: Measure -> Alloc -> Write
      const size = encoder.measure(value)
      const buf = new Uint8Array(size)
      encoder.encode(value, buf, 0)
      return buf
    },
    decode: (buffer, offset = 0) => {
      try {
        return decoder.decode(buffer, offset) as S['$infer']
      } catch (e) {
        if (e instanceof BinError) throw e
        if (e instanceof RangeError) return fail(ErrorCode.EOF, 'Unexpected end of buffer', offset)
        throw e
      }
    },
  }
}

/**
 * The primary namespace for the library.
 * Groups all types and utilities for better discovery.
 */
export const t = {
  ...s,

  // Core Workflow
  compile,

  // Type Helpers
  bool: s.bool,
  i8: s.i8,
  u8: s.u8,
  i16: s.i16,
  u16: s.u16,
  f16: s.f16,
  i32: s.i32,
  u32: s.u32,
  f32: s.f32,
  i64: s.i64,
  u64: s.u64,
  f64: s.f64,
  str: s.str,
  varint: s.varint,

  struct: s.struct,
  list: s.list,
  tuple: s.tuple,
}

const composeEncoder = <S extends Schema<any>>(
  schema: S,
  family: BackendFamily,
  opts?: EncoderOptions,
): Encoder<S['$infer']> => {
  let measure: (val: S['$infer']) => number

  // 1. Sizer Compilation
  if (isSized(schema)) {
    const size = schema.size
    measure = () => size
  } else {
    const sizerBackend = family.sizer()
    const rawSizer = compileOp(schema, sizerBackend)
    measure = sizerBackend.wrap(rawSizer)
  }

  // 2. Writer Compilation
  const writerBackend = family.writer(opts)
  const rawWriter = compileOp(schema, writerBackend)

  // 3. Assembly
  return {
    measure,
    encode: writerBackend.wrap(rawWriter),
  }
}

const composeDecoder = <S extends Schema<any>>(
  schema: S,
  family: BackendFamily,
  opts?: DecoderOptions,
): Decoder<S['$infer']> => {
  const backend = family.reader(opts)
  const rawReader = compileOp(schema, backend)
  const read = backend.wrap(rawReader)
  return { decode: (buf, offset = 0) => read(buf, offset) }
}
