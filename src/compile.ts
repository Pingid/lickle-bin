import { Codec, CompileOptions, Model, Cursor, JitCursor } from './types.js'
import { compiler, if_, let_, ref, scope, Scope, stmt } from './jit/index.js'

const isNode = typeof Buffer !== 'undefined'

let cspBlocksJit: boolean | null = null
const jitAvailable = (): boolean => {
  if (cspBlocksJit !== null) return !cspBlocksJit
  try {
    new Function('return 1')()
    cspBlocksJit = false
    return true
  } catch {
    cspBlocksJit = true
    return false
  }
}

const createJitCursor = (c: Scope, pos: string, buf: string): JitCursor => {
  let staticOffset = 0
  let directMode = false
  let usedBuffer = false
  let usedView = false

  const advance = (n: number | string) => c.emit(`${pos} += ${n};`)
  const flush = () => {
    if (staticOffset > 0) {
      advance(staticOffset)
      staticOffset = 0
    }
    directMode = true
  }

  return {
    buf: buf,
    view: () => {
      if (usedView) return 'view'
      c.emit(`const view = new DataView(${buf}.buffer, ${buf}.byteOffset, ${buf}.byteLength);`)
      usedView = true
      return 'view'
    },
    buffer: () => {
      if (usedBuffer) return 'buffer'
      c.emit(`const buffer = Buffer.from(${buf}.buffer, ${buf}.byteOffset, ${buf}.byteLength);`)
      usedBuffer = true
      return 'buffer'
    },
    offset: (n = 0) => {
      const total = staticOffset + n
      return total === 0 ? pos : `${pos} + ${total}`
    },
    advance: (n) => {
      if (directMode || typeof n === 'string') {
        flush()
        advance(n)
      } else {
        staticOffset += n
      }
    },
    flush,
  }
}

const DEFAULT_OPTS: CompileOptions = {
  strictRange: false,
  maxListLength: 1_000_000,
  maxBytesLength: 10 * 1024 * 1024 * 1024,
  target: isNode ? 'node' : 'web',
  debug: false,
}

const createNodeCursor = (buf: Uint8Array, offset: number): Cursor => ({
  buf,
  pos: offset,
  view: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
  buffer: Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength),
})

const createWebCursor = (buf: Uint8Array, offset: number): Cursor =>
  ({
    buf,
    pos: offset,
    view: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
  }) as Cursor

export const compile = <T>(
  rootCodec: Codec<T>,
  userOpts: { mode?: 'jit' | 'runtime' } & Partial<CompileOptions> = {},
): Model<T> => {
  const opts = { ...DEFAULT_OPTS, ...userOpts }
  const mode = (opts.mode ?? 'jit') === 'jit' && jitAvailable() ? 'jit' : 'runtime'
  const useNode = opts.target === 'node' && isNode

  // --- 1. Resolve Runtime Implementation ---
  const rtReadFactory = (useNode ? rootCodec.nr : null) ?? rootCodec.wr
  const rtWriteFactory = (useNode ? rootCodec.nw : null) ?? rootCodec.ww
  const rtSizeFactory = rootCodec.s

  if (!rtReadFactory || !rtWriteFactory) {
    throw new Error(`Codec "${rootCodec.name}" is missing runtime implementations for this platform.`)
  }

  const read = rtReadFactory(opts)
  const write = rtWriteFactory(opts)
  const rtSize = rtSizeFactory ? rtSizeFactory(opts) : null
  const createCursor = useNode ? createNodeCursor : createWebCursor

  // --- 2. Resolve Measurement Logic ---
  let measure: (val: T) => number
  if ('size' in rootCodec && typeof (rootCodec as any).size === 'number') {
    const fixed = (rootCodec as any).size
    measure = () => fixed
  } else if (rtSize) {
    const dummy = { buf: new Uint8Array(0), pos: 0 } as Cursor
    measure = (val: T) => rtSize(dummy, val)
  } else {
    throw new Error(`Codec "${rootCodec.name}" must be FixedSize or provide a Sizer (s).`)
  }

  // --- 3. Resolve JIT Implementation ---
  const jitReadFactory = mode === 'jit' ? ((useNode ? rootCodec.jnr : null) ?? rootCodec.jwr) : null
  const jitWriteFactory = mode === 'jit' ? ((useNode ? rootCodec.jnw : null) ?? rootCodec.jww) : null
  const jitSizeFactory = mode === 'jit' ? rootCodec.js : null

  // Fallback to Runtime Model if JIT is unavailable or explicitly disabled
  if (!jitReadFactory || !jitWriteFactory) {
    return {
      measure,
      encode: (val, buf, offset = 0) => {
        const b = buf ?? new Uint8Array(measure(val))
        const c = createCursor(b, offset)
        write(c as any, val)
        return b
      },
      decode: (buf, offset = 0) => {
        const c = createCursor(buf, offset)
        return read(c as any)
      },
    }
  }

  let measureFn = measure
  if (jitSizeFactory) {
    const jitSizeCompiled = compiler().compile('size', ['val', 'buf', 'offset'], function* (val, buf, offset) {
      const pos = yield* let_('pos', offset)
      const jitSize = jitSizeFactory(opts)
      const s = yield* scope()
      const c = createJitCursor(s, pos, buf)
      const res = yield* jitSize(c, val)
      c.flush()
      yield* stmt`return ${res}`
    })

    measureFn = (val: T) => jitSizeCompiled(val, null, 0) as unknown as number
  }

  // --- 4. JIT Compilation ---
  // Pass arguments directly to avoid object allocation overhead
  const jitWrite = jitWriteFactory(opts)

  const encodeFn = compiler().compile<Model<T>['encode']>(
    'encode',
    ['val', 'buf', 'offset'],
    function* (val, buf, offset) {
      const s = yield* scope()
      const pos = yield* let_('pos', `${offset} ?? 0`)
      const b = yield* let_('buf', `${buf}`)
      yield* if_(`!${buf}`, function* () {
        const size = `${yield* ref(measureFn)}(${val})`
        if (opts.target === 'node') yield* stmt`${b} = Buffer.allocUnsafe(${size})`
        else yield* stmt`${b} = new Uint8Array(${size})`
      })
      const c = createJitCursor(s, pos, b)
      yield* jitWrite(c, val)
      c.flush()
      yield* stmt`return ${b}`
    },
  )

  const decodeFn = compiler().compile('decode', ['buf', 'offset'], function* (buf, offset) {
    const pos = yield* let_('pos', `${offset} ?? 0`)
    const jitRead = jitReadFactory(opts)
    const s = yield* scope()
    const c = createJitCursor(s, pos, buf)
    const res = yield* jitRead(c)
    c.flush()
    yield* stmt`return ${res}`
  })

  return { measure: measureFn, encode: encodeFn, decode: decodeFn }
}
