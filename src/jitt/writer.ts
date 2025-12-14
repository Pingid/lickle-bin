import { JitContext, JitKernel, compile } from './context.js'
import { Backend, DEFAULT_ENCODER_OPTIONS, EncoderOptions, ListOptions } from '../backend.js'

export const createWriter = (userOpts?: EncoderOptions): Backend<JitContext, 'write', JitKernel> => {
  const opts = { ...DEFAULT_ENCODER_OPTIONS, ...userOpts }

  return {
    mode: 'write',
    bool: bool(opts),
    i8: i8(opts),
    u8: u8(opts),
    i16: i16(opts),
    u16: u16(opts),
    f16: f16(opts),
    i32: i32(opts),
    u32: u32(opts),
    f32: f32(opts),
    i64: i64(opts),
    u64: u64(opts),
    f64: f64(opts),
    varint: varint(opts),
    str,
    bytes,
    struct: struct(opts),
    tuple: tuple(opts),
    list: list(opts),
    wrap: (internal) => {
      const fn = compile('JitEncode', 'buf', ['input', 'buf', 'pos'], (c) => {
        internal(c, 'input')
        c.stmt`return ${c.pos}`
      })
      return (val: any, buf: Uint8Array, offset: number) => fn(val, buf, offset)
    },
  }
}

const bool = (_opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Bool']) => {
  c.stmt`${c.buf}[${c.pos}] = ${v} ? 1 : 0`
  c.skip(1)
}

const i8 = (opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Num']) => {
  strictRange(c, opts, 'i8', v, -128, 127)
  c.stmt`${c.buf}[${c.pos}] = ${v}`
  c.skip(1)
}

const u8 = (opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Num']) => {
  strictRange(c, opts, 'u8', v, 0, 255)
  c.stmt`${c.buf}[${c.pos}] = ${v}`
  c.skip(1)
}

const i16 = (opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  strictRange(c, opts, 'i16', v, -32768, 32767)
  writeInt(c, v, 2, !!le)
}

const u16 = (opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  strictRange(c, opts, 'u16', v, 0, 65535)
  writeInt(c, v, 2, !!le)
}

const f16 = (_opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  writeScratch(c, 'setFloat16', 2, !!le, v)
}

const i32 = (opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  strictRange(c, opts, 'i32', v, -2147483648, 2147483647)
  writeInt(c, v, 4, !!le)
}

const u32 = (opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  strictRange(c, opts, 'u32', v, 0, 4294967295)
  writeInt(c, v, 4, !!le)
}

const f32 = (_opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) =>
  writeScratch(c, 'setFloat32', 4, !!le, v)

const i64 = (_opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['BigNum']) =>
  writeScratch(c, 'setBigInt64', 8, !!le, v)

const u64 = (_opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['BigNum']) =>
  writeScratch(c, 'setBigUint64', 8, !!le, v)

const f64 = (_opts: EncoderOptions) => (le?: boolean) => (c: JitContext, v: JitKernel['Num']) =>
  writeScratch(c, 'setFloat64', 8, !!le, v)

const writeInt = (c: JitContext, v: string, bytes: number, le: boolean) => {
  for (let i = 0; i < bytes; i++) {
    const shift = le ? i * 8 : (bytes - 1 - i) * 8
    const val = shift === 0 ? v : `(${v} >>> ${shift})`
    const idx = i === 0 ? c.pos : `${c.pos}+${i}`
    c.stmt`${c.buf}[${idx}] = ${val}`
  }
  c.skip(bytes)
}

const strictRange = (c: JitContext, opts: EncoderOptions, name: string, value: string, min: number, max: number) => {
  if (opts.strictRange) {
    c.check(`${value} < ${min} || ${value} > ${max}`, `Value out of range for ${name}`)
  }
}

const varint = (opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.check(`${v} < 0`, 'VarInt must be non-negative')
  }

  const val = c.let`${v}`

  c.block(`while (${val} > 127)`, () => {
    c.stmt`${c.buf}[${c.pos}] = (${val} & 127) | 128`
    c.skip(1)
    c.stmt`${val} = Math.floor(${val} / 128)`
  })
  c.stmt`${c.buf}[${c.pos}] = ${val}`
  c.skip(1)
}

const str = () => (c: JitContext, v: string) => {
  const startPos = c.def`${c.pos}`
  c.skip(4)

  const written = c.writeString(v)

  c.stmt`${c.buf}[${startPos}] = (${written} >>> 24)`
  c.stmt`${c.buf}[${startPos}+1] = (${written} >>> 16)`
  c.stmt`${c.buf}[${startPos}+2] = (${written} >>> 8)`
  c.stmt`${c.buf}[${startPos}+3] = ${written}`

  c.stmt`${c.pos} += ${written}`
}

const bytes = () => (c: JitContext, v: JitKernel['Bytes']) => {
  const len = `${v}.length`
  c.stmt`${c.buf}[${c.pos}] = (${len} >>> 24)`
  c.stmt`${c.buf}[${c.pos}+1] = (${len} >>> 16)`
  c.stmt`${c.buf}[${c.pos}+2] = (${len} >>> 8)`
  c.stmt`${c.buf}[${c.pos}+3] = ${len}`
  c.skip(4)

  c.stmt`${c.buf}.set(${v}, ${c.pos})`
  c.stmt`${c.pos} += ${len}`
}

const writeScratch = (c: JitContext, method: string, bytes: number, le: boolean, v: string) => {
  const sArr = c.use('scratchBuf')
  const sView = c.use('scratchView')

  c.stmt`${sView}.${method}(0, ${v}, ${le})`
  for (let i = 0; i < bytes; i++) {
    c.stmt`${c.buf}[${c.pos}+${i}] = ${sArr}[${i}]`
  }
  c.skip(bytes)
}

const struct =
  (_opts: EncoderOptions) =>
  (shape: Record<string, (c: JitContext, v: string) => void>) =>
  (c: JitContext, v: string) => {
    for (const key in shape) {
      // v is the variable name of the struct instance
      const prop = c.access(v, key)
      shape[key]!(c, prop)
    }
  }

const tuple =
  (_opts: EncoderOptions) => (items: ((c: JitContext, v: string) => void)[]) => (c: JitContext, v: string) => {
    for (let i = 0; i < items.length; i++) {
      items[i]!(c, `${v}[${i}]`)
    }
  }

const list =
  (_opts: EncoderOptions) =>
  (inner: (c: JitContext, v: any) => void, listOpts?: ListOptions) =>
  (c: JitContext, v: any[]) => {
    const len = c.def`${v}.length`

    if (listOpts?.varint) {
      const tempLen = c.let`${len}`
      c.block(`while (${tempLen} > 127)`, () => {
        c.stmt`${c.buf}[${c.pos}] = (${tempLen} & 127) | 128`
        c.skip(1)
        c.stmt`${tempLen} = Math.floor(${tempLen} / 128)`
      })
      c.stmt`${c.buf}[${c.pos}] = ${tempLen}`
      c.skip(1)
    } else {
      c.stmt`${c.buf}[${c.pos}] = (${len} >>> 24)`
      c.stmt`${c.buf}[${c.pos}+1] = (${len} >>> 16)`
      c.stmt`${c.buf}[${c.pos}+2] = (${len} >>> 8)`
      c.stmt`${c.buf}[${c.pos}+3] = ${len}`
      c.skip(4)
    }

    c.loop(len, (i) => inner(c, `${v}[${i}]`))
  }
