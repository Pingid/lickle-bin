import { isFixedSize, BinCode, CompileOptions, Model, Cursor } from './types.js'
import { build, JitBuilder, Ref } from './jit/lib.js'
import { JitCursor } from './jit/index.js'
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

// Shared dependencies for JIT compiled functions
const scratchBuf = new Uint8Array(8)
const deps = {
  scratchBuf,
  scratchView: new DataView(scratchBuf.buffer),
  encoder: new TextEncoder(),
  decoder: new TextDecoder(),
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

  // Helper to inject Buffer coercion for Node.js targets
  const ensureNodeBuffer = (b: JitBuilder, bufRef: Ref<Buffer>) => {
    if (opts.target === 'node') {
      const notBuffer = b.not(b.prop(bufRef, 'write'))
      b.if(notBuffer, () => {
        const Buf = b.global('Buffer')
        b.assign(
          bufRef,
          b.call(
            b.prop(Buf, 'from'),
            b.prop(bufRef, 'buffer'),
            b.prop(bufRef, 'byteOffset'),
            b.prop(bufRef, 'byteLength'),
          ),
        )
      })
    }
  }

  // --- Encode Function Generation ---
  let encodeUsedDeps = new Set<string>()
  const encodeSrc = build((b) => {
    const val = b.raw<any>('val')
    const buf = b.raw<Uint8Array>('buf')
    const offset = b.raw<number>('offset')

    ensureNodeBuffer(b, buf)

    const pos = b.let<number>('pos', offset)

    const cursor: JitCursor = {
      buf,
      pos,
      increment: (n) => b.assign(pos, b.add(pos, n)),
      use: (key) => {
        encodeUsedDeps.add(key)
        return b.global(key)
      },
    }

    jit.write({ c: cursor, b }, val)
    b.return(pos)
  })

  const encodeDepsList = Array.from(encodeUsedDeps).join(', ')
  const encodeFactorySrc = `
    return function(val, buf, offset) {
      ${encodeDepsList ? `const { ${encodeDepsList} } = deps;` : ''}
      ${encodeSrc}
    }
  `

  // eslint-disable-next-line no-new-func
  const createEncodeFn = new Function('deps', encodeFactorySrc)
  const encodeFn = createEncodeFn(deps) as (v: T, b: Uint8Array, o: number) => number

  const wrappedEncoder = (val: T, buf?: Uint8Array, offset = 0) => {
    if (!buf) {
      const size = measure(val)
      if (opts.target === 'node') {
        buf = Buffer.allocUnsafe(size)
      } else {
        buf = new Uint8Array(size)
      }
    }
    encodeFn(val, buf, offset)
    return buf
  }

  // --- Decode Function Generation ---
  let decodeUsedDeps = new Set<string>()
  const decodeSrc = build((b) => {
    const buf = b.raw<Uint8Array>('buf')
    const offset = b.raw<number>('offset')
    ensureNodeBuffer(b, buf)
    const pos = b.let('pos', offset)
    const cursor: JitCursor = {
      buf,
      pos,
      increment: (n) => b.assign(pos, b.add(pos, n)),
      use: (key) => {
        decodeUsedDeps.add(key)
        return b.global(key)
      },
    }
    const res = jit.read({ c: cursor, b })
    b.return(res)
  })

  const decodeDepsList = Array.from(decodeUsedDeps).join(', ')
  const decodeFactorySrc = `
    return function(buf, offset) {
      ${decodeDepsList ? `const { ${decodeDepsList} } = deps;` : ''}
      ${decodeSrc}
    }
  `

  // eslint-disable-next-line no-new-func
  const createDecodeFn = new Function('deps', decodeFactorySrc)
  const decodeFn = createDecodeFn(deps) as (b: Uint8Array, o: number) => T

  return {
    measure,
    encode: wrappedEncoder,
    decode: (buf, offset = 0) => decodeFn(buf, offset),
  }
}
