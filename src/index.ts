import { BackendFamily, DecoderOptions, EncoderOptions } from './backend.js'
import { Decoder, Encoder } from './types.js'
import { isSized } from './schema/index.js'
import { Schema } from './schema/index.js'
import { compile } from './compiler.js'
import { runtime } from './runtime/index.js'

export { runtime } from './runtime/index.js'
export { jitt } from './jitt/index.js'
export type { BackendFamily, DecoderOptions, EncoderOptions } from './backend.js'
export * from './schema/index.js'
export * from './types.js'

/**
 * Composes an Encoder using the provided backend strategy.
 */
export const composeEncoder = <S extends Schema<any>>(
  schema: S,
  family: BackendFamily,
  opts?: EncoderOptions,
): Encoder<S['$infer']> => {
  let measure: (val: S['$infer']) => number
  if (isSized(schema)) {
    const size = schema.size
    measure = () => size
  } else {
    const sizerBackend = family.sizer()
    const rawSizer = compile(schema, sizerBackend)
    measure = sizerBackend.wrap(rawSizer)
  }

  // 2. Writer Compilation
  const writerBackend = family.writer(opts)
  const rawWriter = compile(schema, writerBackend)

  // 3. Assembly
  return {
    measure,
    encode: writerBackend.wrap(rawWriter),
  }
}

/**
 * Composes a Decoder using the provided backend strategy.
 */
export const composeDecoder = <S extends Schema<any>>(
  schema: S,
  family: BackendFamily,
  opts?: DecoderOptions,
): Decoder<S['$infer']> => {
  const backend = family.reader(opts)
  const rawReader = compile(schema, backend)
  const read = backend.wrap(rawReader)
  return { decode: (buf, offset = 0) => read(buf, offset) }
}

export const encode = <S extends Schema<any>>(schema: S, value: S['$infer'], opts?: EncoderOptions): Uint8Array => {
  const encoder = composeEncoder(schema, runtime, opts)
  const size = encoder.measure(value)
  const buf = new Uint8Array(size)
  encoder.encode(value, buf, 0)
  return buf
}

export const decode = <S extends Schema<any>>(schema: S, buffer: Uint8Array, opts?: DecoderOptions): S['$infer'] => {
  const decoder = composeDecoder(schema, runtime, opts)
  return decoder.decode(buffer) as S['$infer']
}
