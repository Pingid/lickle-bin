import { isFixedSize, BinCode, CompileOptions, Model, Cursor } from './types.js'
import { compileJitFunction } from './jit.js'
import { resolveTarget } from './utils.js'

const DEFAULT_COMPILE_OPTIONS: CompileOptions = {
  strictRange: false,
  maxListLength: 1_000_000,
  maxBytesLength: 10 * 1024 * 1024 * 1024,
  debug: false,
}

const createCursor = (buf: Uint8Array, offset = 0): Cursor => {
  return {
    buf,
    view: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    buffer: (typeof Buffer !== 'undefined'
      ? Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)
      : buf) as unknown as Buffer,
    pos: offset,
  }
}

export const compile = <T>(
  rootCodec: BinCode<T>,
  userOpts: { mode?: 'jit' | 'runtime' } & CompileOptions = {},
): Model<T> => {
  const DUMMY_CURSOR = createCursor(new Uint8Array(0))

  const opts = {
    ...DEFAULT_COMPILE_OPTIONS,
    target: resolveTarget(userOpts.target),
    ...userOpts,
  }

  const runtime = rootCodec.runtime(opts)
  const canJit = opts.mode !== 'runtime' && rootCodec.jit

  const measure = isFixedSize(rootCodec) ? () => rootCodec.size : (val: T) => runtime.size(DUMMY_CURSOR, val)

  if (!canJit) {
    return {
      measure,
      encode: (val: T, buf?: Uint8Array, offset = 0) => {
        if (!buf) {
          const size = measure(val)
          buf = new Uint8Array(size)
        }
        const c = createCursor(buf, offset)
        runtime.write(c, val)
        return c.buf
      },
      decode: (buf: Uint8Array, offset = 0) => runtime.read(createCursor(buf, offset)),
    } as Model<T>
  }

  const jit = rootCodec.jit(opts)

  const ensureBuffer = opts.target !== 'web'

  const encoderFn = compileJitFunction(
    'encode',
    ['val', 'buf', 'offset = 0'],
    (c) => {
      c.stmt`let ${c.pos} = offset`
      jit.write(c, 'val')
      c.stmt`return ${c.pos}`
    },
    { ensureBuffer },
  )

  const wrappedEncoder = (val: T, buf?: Uint8Array, offset = 0) => {
    if (!buf) {
      const size = measure(val)
      if (opts.target === 'node') {
        buf = Buffer.allocUnsafe(size)
      } else {
        buf = new Uint8Array(size)
      }
    }
    encoderFn(val, buf, offset)
    return buf
  }

  const decoderFn = compileJitFunction(
    'decode',
    ['buf', 'offset = 0'],
    (c) => {
      c.stmt`let ${c.pos} = offset`
      const res = jit.read(c)
      c.stmt`return ${res}`
    },
    { ensureBuffer },
  )

  return {
    measure,
    encode: wrappedEncoder,
    decode: decoderFn,
  }
}
