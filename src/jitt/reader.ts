import { Backend, DEFAULT_DECODER_OPTIONS, DecoderOptions } from '../backend.js'
import { createCtx, JitContext, JitKernel } from './context.js'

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
    str: str(opts),
    struct: (shape) => (c) => {
      const keys = Object.keys(shape)

      // OPTIMIZATION: Register Pressure Heuristic
      // If we have too many fields, keeping all variables alive causes stack spilling.
      // We switch to incremental assignment for large structs.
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
    },

    list: (inner) => (c) => {
      const len = c.var('len')
      const arr = c.var('arr')
      const i = c.var('i')

      // Read length
      c.write(`const ${len} = ${c.view}.getUint32(${c.pos}, false);`)
      c.write(`${c.pos} += 4;`)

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
    },

    wrap: (internal) => {
      const c = createCtx()

      // OPTIMIZATION: Use a local variable for position
      // Mutating arguments ('pos') is bad for optimization.
      // We accept 'argPos', assign it to local 'pos', and use 'pos' internally.
      const argPos = 'argPos'
      c.write(`let ${c.pos} = ${argPos};`)

      c.write(`const ${c.view} = new DataView(${c.buf}.buffer, ${c.buf}.byteOffset, ${c.buf}.byteLength);`)

      const resultVar = internal(c)

      c.write(`return ${resultVar};`) // Return ONLY the result, we don't need pos for decode usually

      const fnBody = c.body()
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
  c.write(`const ${v} = ${c.view}.getUint8(${c.pos}) !== 0;`)
  c.write(`${c.pos}++;`)
  return v
}

const i8 = () => (c: JitContext) => {
  const v = c.var('i8')
  c.write(`const ${v} = ${c.view}.getInt8(${c.pos});`)
  c.write(`${c.pos}++;`)
  return v
}

const u8 = () => (c: JitContext) => {
  const v = c.var('u8')
  c.write(`const ${v} = ${c.view}.getUint8(${c.pos});`)
  c.write(`${c.pos}++;`)
  return v
}

const i16 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('i16')
  c.write(`const ${v} = ${c.view}.getInt16(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
  return v
}

const u16 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('u16')
  c.write(`const ${v} = ${c.view}.getUint16(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
  return v
}

const f16 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('f16')
  c.write(`const ${v} = ${c.view}.getFloat16(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
  return v
}

const i32 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('i32')
  c.write(`const ${v} = ${c.view}.getInt32(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
  return v
}

const u32 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('u32')
  c.write(`const ${v} = ${c.view}.getUint32(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
  return v
}

const f32 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('f32')
  c.write(`const ${v} = ${c.view}.getFloat32(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
  return v
}

const i64 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('i64')
  c.write(`const ${v} = ${c.view}.getBigInt64(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
  return v
}

const u64 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('u64')
  c.write(`const ${v} = ${c.view}.getBigUint64(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
  return v
}

const f64 = (le?: boolean) => (c: JitContext) => {
  const v = c.var('f64')
  c.write(`const ${v} = ${c.view}.getFloat64(${c.pos}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
  return v
}

const decoder = new TextDecoder('utf-8', { fatal: true })
const str = (opts: DecoderOptions) => () => (c: JitContext) => {
  const len = c.var('strLen')
  const v = c.var('strVal')
  const dec = c.import('decoder', decoder)

  c.write(`const ${len} = ${c.view}.getUint32(${c.pos}, false);`)
  c.write(`${c.pos} += 4;`)

  if (opts.maxStringLength !== undefined && opts.maxStringLength < Infinity) {
    c.write(
      `if (${len} > ${opts.maxStringLength}) throw new Error("String length " + ${len} + " exceeds max ${opts.maxStringLength}");`,
    )
  }

  // Decode
  c.write(`const ${v} = ${dec}.decode(${c.buf}.subarray(${c.pos}, ${c.pos} + ${len}));`)
  c.write(`${c.pos} += ${len};`)

  return v
}

// const genFastString = (c: JitContext, lenVar: string, resultVar: string) => {
//   // Only use fast path for strings < 48 bytes (heuristic)
//   c.write(`if (${lenVar} < 48) {`)
//   c.write(`  let ${resultVar} = "";`)
//   c.write(`  let i = 0;`)
//   c.write(`  while (i < ${lenVar}) {`)
//   c.write(`    let b = ${c.buf}[${c.pos} + i];`)
//   c.write(`    if (b < 128) {`)
//   c.write(`      ${resultVar} += String.fromCharCode(b);`)
//   c.write(`      i++;`)
//   c.write(`    } else if ((b & 0xe0) === 0xc0) {`)
//   c.write(`      ${resultVar} += String.fromCharCode(((b & 0x1f) << 6) | (${c.buf}[${c.pos} + i + 1] & 0x3f));`)
//   c.write(`      i += 2;`)
//   c.write(`    } else if ((b & 0xf0) === 0xe0) {`)
//   c.write(
//     `      ${resultVar} += String.fromCharCode(((b & 0x0f) << 12) | ((${c.buf}[${c.pos} + i + 1] & 0x3f) << 6) | (${c.buf}[${c.pos} + i + 2] & 0x3f));`,
//   )
//   c.write(`      i += 3;`)
//   c.write(`    } else {`)
//   // Fallback for 4-byte chars (rare) or just let TextDecoder handle complex cases
//   c.write(
//     `      ${resultVar} = ${c.import('decoder', decoder)}.decode(${c.buf}.subarray(${c.pos}, ${c.pos} + ${lenVar}));`,
//   )
//   c.write(`      break;`)
//   c.write(`    }`)
//   c.write(`  }`)
//   c.write(`} else {`)
//   // Fallback for long strings
//   c.write(`  ${resultVar} = ${c.import('decoder', decoder)}.decode(${c.buf}.subarray(${c.pos}, ${c.pos} + ${lenVar}));`)
//   c.write(`}`)
// }
