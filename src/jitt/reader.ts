import { Backend, DEFAULT_DECODER_OPTIONS, DecoderOptions, ListOptions } from '../backend.js'
import { JitContext, JitKernel, compile } from './context.js'

export const createReader = (userOpts?: DecoderOptions): Backend<JitContext, 'read', JitKernel> => {
  const opts = { ...DEFAULT_DECODER_OPTIONS, ...userOpts }

  return {
    mode: 'read',
    bool,
    i8,
    u8,
    i16: i16(opts),
    u16: u16(opts),
    f16: f16(opts),
    i32: i32(opts),
    u32: u32(opts),
    f32: f32(opts),
    i64: i64(opts),
    u64: u64(opts),
    f64: f64(opts),
    varint,
    str: str(opts),
    bytes: bytes(opts),
    struct: struct(opts),
    tuple: tuple(opts),
    list: list(opts),

    wrap: (internal) => {
      const fn = compile('JitDecode', 'buf', ['buf', 'argPos'], (c) => {
        const argPos = 'argPos'
        c.stmt`let ${c.pos} = ${argPos}`
        const resultVar = internal(c)
        c.stmt`return ${resultVar}`
      })
      return (buf: Uint8Array, offset = 0) => {
        return fn(buf, offset)
      }
    },
  }
}

// const

const bool = () => (c: JitContext) => {
  const v = c.def`${c.buf}[${c.pos}] !== 0`
  c.skip(1)
  return v
}

const i8 = () => (c: JitContext) => {
  const v = c.def`(${c.buf}[${c.pos}] << 24) >> 24`
  c.skip(1)
  return v
}

const u8 = () => (c: JitContext) => {
  const v = c.def`${c.buf}[${c.pos}]`
  c.skip(1)
  return v
}

const i16 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readInt(c, 2, !!le, true)
const u16 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readInt(c, 2, !!le, false)
const i32 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readInt(c, 4, !!le, true)
const u32 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readInt(c, 4, !!le, false)

const f16 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readScratch(c, 'getFloat16', 2, !!le)
const f32 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readScratch(c, 'getFloat32', 4, !!le)
const i64 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readScratch(c, 'getBigInt64', 8, !!le)
const u64 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readScratch(c, 'getBigUint64', 8, !!le)
const f64 = (_opts: DecoderOptions) => (le?: boolean) => (c: JitContext) => readScratch(c, 'getFloat64', 8, !!le)

const varint = () => (c: JitContext) => {
  const v = c.let`0`
  const shift = c.let`0`

  c.block(`while(true)`, () => {
    const b = c.def`${c.buf}[${c.pos}]`
    c.skip(1)
    c.stmt`${v} += (${b} & 0x7f) * (2 ** ${shift})`
    c.stmt`if ((${b} & 0x80) === 0) break`
    c.stmt`${shift} += 7`
  })

  return v
}

const str = (opts: DecoderOptions) => () => (c: JitContext) => {
  const len = c.def`((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0`
  c.skip(4)

  if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
    c.check(`${len} > ${opts.maxBytesLength}`, `String length exceeds max ${opts.maxBytesLength}`)
  }

  const v = c.readString(len)
  c.assign(c.pos, `${c.pos} + ${len}`)

  return v
}

const bytes = (opts: DecoderOptions) => () => (c: JitContext) => {
  const len = c.def`((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0`
  c.skip(4)

  if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
    c.check(`${len} > ${opts.maxBytesLength}`, `Bytes length exceeds max ${opts.maxBytesLength}`)
  }

  const v = c.def`${c.buf}.slice(${c.pos}, ${c.pos} + ${len})`
  c.assign(c.pos, `${c.pos} + ${len}`)

  return v
}

const struct = (_opts: DecoderOptions) => (shape: Record<string, (c: JitContext) => string>) => (c: JitContext) => {
  const keys = Object.keys(shape)

  if (keys.length > 5) {
    const result = c.def`{}`

    for (const key of keys) {
      // 1. Run the inner decoder
      const val = shape[key]!(c)

      // 2. Assign immediately so 'val' can be garbage collected from registers
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`
      c.stmt`${result}.${safeKey} = ${val}`
    }
    return result
  }

  // Fast Path: Object Literal for small structs
  const vars: string[] = []
  for (let i = 0; i < keys.length; i++) {
    vars.push(shape[keys[i]!]!(c))
  }

  const fields = keys
    .map((key, i) => {
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`
      return `${safeKey}: ${vars[i]}`
    })
    .join(', ')

  return c.def`{ ${fields} }`
}

const tuple = (_opts: DecoderOptions) => (items: ((c: JitContext) => string)[]) => (c: JitContext) => {
  const vars: string[] = []
  for (let i = 0; i < items.length; i++) {
    vars.push(items[i]!(c))
  }
  return c.def`[${vars.join(', ')}]`
}

const list =
  (opts: DecoderOptions) => (inner: (c: JitContext) => string, listOpts?: ListOptions) => (c: JitContext) => {
    let len: string

    if (listOpts?.varint) {
      len = c.let`0`
      const shift = c.let`0`
      c.block(`while(true)`, () => {
        const b = c.def`${c.buf}[${c.pos}]`
        c.skip(1)
        c.stmt`${len} += (${b} & 0x7f) * (2 ** ${shift})`
        c.stmt`if ((${b} & 0x80) === 0) break`
        c.stmt`${shift} += 7`
      })
    } else {
      len = c.def`((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0`
      c.skip(4)
    }

    if (opts.maxListLength !== undefined && opts.maxListLength < Infinity) {
      c.check(`${len} > ${opts.maxListLength}`, 'Max list length exceeded')
    }

    const arr = c.def`new Array(${len})`

    c.loop(len, (i) => {
      const item = inner(c)
      c.stmt`${arr}[${i}] = ${item}`
    })
    return arr as any
  }

const readInt = (c: JitContext, bytes: number, le: boolean, signed: boolean) => {
  const parts: string[] = []
  for (let i = 0; i < bytes; i++) {
    const shift = le ? i * 8 : (bytes - 1 - i) * 8
    const idx = i === 0 ? c.pos : `${c.pos}+${i}`
    const part = shift === 0 ? `${c.buf}[${idx}]` : `(${c.buf}[${idx}] << ${shift})`
    parts.push(part)
  }

  let expr = `(${parts.join(' | ')})`

  if (signed) {
    const bitDiff = 32 - bytes * 8
    if (bitDiff > 0) {
      expr = `(${expr} << ${bitDiff}) >> ${bitDiff}`
    }
  } else {
    expr = `${expr} >>> 0`
  }

  const v = c.def`${expr}`
  c.skip(bytes)
  return v
}

const readScratch = (c: JitContext, method: string, bytes: number, le: boolean) => {
  const sArr = c.use('scratchBuf')
  const sView = c.use('scratchView')

  for (let i = 0; i < bytes; i++) {
    c.stmt`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}]`
  }

  const v = c.def`${sView}.${method}(0, ${le})`
  c.skip(bytes)
  return v
}
