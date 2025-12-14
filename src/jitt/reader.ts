import { Backend, DEFAULT_DECODER_OPTIONS, DecoderOptions, ListOptions } from '../backend.js'
import { createCtx, JitContext, JitKernel } from './context.js'

// Scratch buffer for float/bigint conversion to avoid DataView allocation per call
const scratchBuf = new Uint8Array(8)
const scratchView = new DataView(scratchBuf.buffer)

export const createReader = (userOpts?: DecoderOptions): Backend<JitContext, 'read', JitKernel> => {
  const opts = { ...DEFAULT_DECODER_OPTIONS, ...userOpts }

  return {
    mode: 'read',
    bool,
    i8,
    u8,
    i16,
    u16,
    f16,
    i32,
    u32,
    f32,
    i64,
    u64,
    f64,
    varint,
    str: str(opts),
    bytes: bytes(opts),
    struct: struct(opts),
    list: list(opts),

    wrap: (internal) => {
      const c = createCtx()
      const argPos = 'argPos'
      c.write(`let ${c.pos} = ${argPos};`)

      const resultVar = internal(c)

      c.write(`return ${resultVar};`) // Return ONLY the result, we don't need pos for decode usually

      let fnBody = c.body()
      if (c.isViewUsed()) {
        fnBody = `const ${c.view} = new DataView(${c.buf}.buffer, ${c.buf}.byteOffset, ${c.buf}.byteLength);\n` + fnBody
      }

      const importKeys = Array.from(c.imports.keys())
      const importValues = Array.from(c.imports.values())

      const factory = new Function(
        ...importKeys,
        `return function JitDecode(${c.buf}, ${argPos}) {
          ${fnBody}
        }`,
      )

      const fn = factory(...importValues)

      return (buf: Uint8Array) => {
        return fn(buf, 0)
      }
    },
  }
}

// const

const bool = () => (c: JitContext) => {
  const v = c.var('bool')
  c.write(`const ${v} = ${c.buf}[${c.pos}] !== 0;`)
  c.write(`${c.pos}++;`)
  return v
}

const i8 = () => (c: JitContext) => {
  const v = c.var('i8')
  c.write(`const ${v} = (${c.buf}[${c.pos}] << 24) >> 24;`)
  c.write(`${c.pos}++;`)
  return v
}

const u8 = () => (c: JitContext) => {
  const v = c.var('u8')
  c.write(`const ${v} = ${c.buf}[${c.pos}];`)
  c.write(`${c.pos}++;`)
  return v
}

const i16 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('i16')
  if (le) {
    c.write(`const ${v} = (${c.buf}[${c.pos}] | (${c.buf}[${c.pos}+1] << 8)) << 16 >> 16;`)
  } else {
    c.write(`const ${v} = ((${c.buf}[${c.pos}] << 8) | ${c.buf}[${c.pos}+1]) << 16 >> 16;`)
  }
  c.write(`${c.pos} += 2;`)
  return v
}

const u16 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('u16')
  if (le) {
    c.write(`const ${v} = ${c.buf}[${c.pos}] | (${c.buf}[${c.pos}+1] << 8);`)
  } else {
    c.write(`const ${v} = (${c.buf}[${c.pos}] << 8) | ${c.buf}[${c.pos}+1];`)
  }
  c.write(`${c.pos} += 2;`)
  return v
}

const f16 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('f16')
  const sView = c.import('scratchView', scratchView)
  const sArr = c.import('scratchBuf', scratchBuf)
  for (let i = 0; i < 2; i++) {
    c.write(`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}];`)
  }
  c.write(`const ${v} = ${sView}.getFloat16(0, ${!!le});`)
  c.write(`${c.pos} += 2;`)
  return v
}

const i32 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('i32')
  if (le) {
    c.write(
      `const ${v} = ${c.buf}[${c.pos}] | (${c.buf}[${c.pos}+1] << 8) | (${c.buf}[${c.pos}+2] << 16) | (${c.buf}[${c.pos}+3] << 24);`,
    )
  } else {
    c.write(
      `const ${v} = (${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3];`,
    )
  }
  c.write(`${c.pos} += 4;`)
  return v
}

const u32 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('u32')
  if (le) {
    c.write(
      `const ${v} = (${c.buf}[${c.pos}] | (${c.buf}[${c.pos}+1] << 8) | (${c.buf}[${c.pos}+2] << 16) | (${c.buf}[${c.pos}+3] << 24)) >>> 0;`,
    )
  } else {
    c.write(
      `const ${v} = ((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0;`,
    )
  }
  c.write(`${c.pos} += 4;`)
  return v
}

const f32 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('f32')
  const sView = c.import('scratchView', scratchView)
  const sArr = c.import('scratchBuf', scratchBuf)
  for (let i = 0; i < 4; i++) {
    c.write(`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}];`)
  }
  c.write(`const ${v} = ${sView}.getFloat32(0, ${!!le});`)
  c.write(`${c.pos} += 4;`)
  return v
}

const i64 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('i64')
  const sView = c.import('scratchView', scratchView)
  const sArr = c.import('scratchBuf', scratchBuf)
  for (let i = 0; i < 8; i++) {
    c.write(`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}];`)
  }
  c.write(`const ${v} = ${sView}.getBigInt64(0, ${!!le});`)
  c.write(`${c.pos} += 8;`)
  return v
}

const u64 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('u64')
  const sView = c.import('scratchView', scratchView)
  const sArr = c.import('scratchBuf', scratchBuf)
  for (let i = 0; i < 8; i++) {
    c.write(`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}];`)
  }
  c.write(`const ${v} = ${sView}.getBigUint64(0, ${!!le});`)
  c.write(`${c.pos} += 8;`)
  return v
}

const f64 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('f64')
  const sView = c.import('scratchView', scratchView)
  const sArr = c.import('scratchBuf', scratchBuf)
  for (let i = 0; i < 8; i++) {
    c.write(`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}];`)
  }
  c.write(`const ${v} = ${sView}.getFloat64(0, ${!!le});`)
  c.write(`${c.pos} += 8;`)
  return v
}

// ==========================================
// VarInt
// ==========================================
const varint = () => (c: JitContext) => {
  const v = c.var('v')
  const shift = c.var('shift')
  const b = c.var('b')

  c.write(`let ${v} = 0;`)
  c.write(`let ${shift} = 0;`)
  c.write(`while(true) {`)
  c.write(`  const ${b} = ${c.buf}[${c.pos}];`)
  c.write(`  ${c.pos}++;`)
  c.write(`  ${v} += (${b} & 0x7f) * (2 ** ${shift});`)
  c.write(`  if ((${b} & 0x80) === 0) break;`)
  c.write(`  ${shift} += 7;`)
  c.write(`}`)

  return v
}

const decoder = new TextDecoder('utf-8', { fatal: true })
const str = (opts: DecoderOptions) => () => (c: JitContext) => {
  const len = c.var('strLen')
  const v = c.var('strVal')
  const dec = c.import('decoder', decoder)

  // u32 BE length
  c.write(
    `const ${len} = ((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0;`,
  )
  c.write(`${c.pos} += 4;`)

  if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
    c.write(
      `if (${len} > ${opts.maxBytesLength}) throw new Error("String length " + ${len} + " exceeds max ${opts.maxBytesLength}");`,
    )
  }

  // Decode
  c.write(`const ${v} = ${dec}.decode(${c.buf}.subarray(${c.pos}, ${c.pos} + ${len}));`)
  c.write(`${c.pos} += ${len};`)

  return v
}

const bytes = (opts: DecoderOptions) => () => (c: JitContext) => {
  const len = c.var('bytesLen')
  const v = c.var('bytesVal')

  // u32 BE length
  c.write(
    `const ${len} = ((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0;`,
  )
  c.write(`${c.pos} += 4;`)

  if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
    c.write(
      `if (${len} > ${opts.maxBytesLength}) throw new Error("Bytes length " + ${len} + " exceeds max ${opts.maxBytesLength}");`,
    )
  }

  // Copy bytes
  c.write(`const ${v} = ${c.buf}.slice(${c.pos}, ${c.pos} + ${len});`)
  c.write(`${c.pos} += ${len};`)

  return v
}

const struct = (opts: DecoderOptions) => (shape: Record<string, (c: JitContext) => string>) => (c: JitContext) => {
  const keys = Object.keys(shape)

  if (keys.length > 5) {
    const result = c.var('struct')
    c.write(`const ${result} = {};`)

    for (const key of keys) {
      // 1. Run the inner decoder
      const val = shape[key]!(c)

      // 2. Assign immediately so 'val' can be garbage collected from registers
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`
      c.write(`${result}.${safeKey} = ${val};`)
    }
    return result
  }

  // Fast Path: Object Literal for small structs
  const vars: string[] = []
  for (let i = 0; i < keys.length; i++) {
    vars.push(shape[keys[i]!]!(c))
  }

  const result = c.var('struct')
  const fields = keys
    .map((key, i) => {
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`
      return `${safeKey}: ${vars[i]}`
    })
    .join(', ')

  c.write(`const ${result} = { ${fields} };`)
  return result
}

const list =
  (opts: DecoderOptions) => (inner: (c: JitContext) => string, listOpts?: ListOptions) => (c: JitContext) => {
    const len = c.var('len')
    const arr = c.var('arr')
    const i = c.var('i')

    // Read length
    if (listOpts?.varint) {
      c.write(`let ${len} = 0;`)
      c.write(`let ${len}_shift = 0;`)
      c.write(`while(true) {`)
      c.write(`  const b = ${c.buf}[${c.pos}];`)
      c.write(`  ${c.pos}++;`)
      c.write(`  ${len} += (b & 0x7f) * (2 ** ${len}_shift);`)
      c.write(`  if ((b & 0x80) === 0) break;`)
      c.write(`  ${len}_shift += 7;`)
      c.write(`}`)
    } else {
      // u32 BE
      c.write(
        `const ${len} = ((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0;`,
      )
      c.write(`${c.pos} += 4;`)
    }

    // Security check (optional, but good for JIT to respect options)
    if (opts.maxListLength !== undefined && opts.maxListLength < Infinity) {
      c.write(`if (${len} > ${opts.maxListLength}) throw new Error("Max list length exceeded");`)
    }

    c.write(`const ${arr} = new Array(${len});`)
    c.write(`for (let ${i} = 0; ${i} < ${len}; ${i}++) {`)

    const item = inner(c)
    c.write(`${arr}[${i}] = ${item};`)

    c.write(`}`)
    return arr as any
  }
