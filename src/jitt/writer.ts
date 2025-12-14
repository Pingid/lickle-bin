import { Backend, DEFAULT_ENCODER_OPTIONS, EncoderOptions, ListOptions } from '../backend.js'
import { createCtx, JitContext, JitKernel } from './context.js'

export const createWriter = (userOpts?: EncoderOptions): Backend<JitContext, 'write', JitKernel> => {
  const opts = { ...DEFAULT_ENCODER_OPTIONS, ...userOpts }

  return {
    mode: 'write',
    bool: bool(opts),
    i8: i8(opts),
    u8: u8(opts),
    i16: (le) => i16(opts, le),
    u16: (le) => u16(opts, le),
    f16: (le) => f16(opts, le),
    i32: (le) => i32(opts, le),
    u32: (le) => u32(opts, le),
    f32: (le) => f32(opts, le),
    i64: (le) => i64(opts, le),
    u64: (le) => u64(opts, le),
    f64: (le) => f64(opts, le),
    varint: varint(opts),
    str,
    bytes,
    struct: struct(opts),
    list: list(opts),
    wrap: (internal) => {
      const c = createCtx()
      const inputVar = 'input'
      internal(c, inputVar as any)
      c.write(`return ${c.pos};`)
      let code = c.body()

      if (c.isViewUsed()) {
        code = `const ${c.view} = new DataView(${c.buf}.buffer, ${c.buf}.byteOffset, ${c.buf}.byteLength);\n` + code
      }

      const importKeys = Array.from(c.imports.keys())
      const importValues = Array.from(c.imports.values())

      const factory = new Function(
        ...importKeys,
        `return function JitEncode(${inputVar}, ${c.buf}, ${c.pos}) {
          ${code}
        }`,
      )
      const fn = factory(...importValues)
      return (val: any, buf: Uint8Array, offset: number) => {
        return fn(val, buf, offset)
      }
    },
  }
}

const bool = (_opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Bool']) => {
  c.write(`${c.buf}[${c.pos}] = ${v} ? 1 : 0;`)
  c.write(`${c.pos}++;`)
}

const i8 = (opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < -128 || ${v} > 127) throw new Error("Value " + ${v} + " out of range for i8");`)
  }
  c.write(`${c.buf}[${c.pos}] = ${v};`)
  c.write(`${c.pos}++;`)
}

const u8 = (opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < 0 || ${v} > 255) throw new Error("Value " + ${v} + " out of range for u8");`)
  }
  c.write(`${c.buf}[${c.pos}] = ${v};`)
  c.write(`${c.pos}++;`)
}

const i16 = (opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < -32768 || ${v} > 32767) throw new Error("Value " + ${v} + " out of range for i16");`)
  }
  if (le) {
    c.write(`${c.buf}[${c.pos}] = ${v};`)
    c.write(`${c.buf}[${c.pos}+1] = (${v} >> 8);`)
  } else {
    c.write(`${c.buf}[${c.pos}] = (${v} >> 8);`)
    c.write(`${c.buf}[${c.pos}+1] = ${v};`)
  }
  c.write(`${c.pos} += 2;`)
}

const u16 = (opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < 0 || ${v} > 65535) throw new Error("Value " + ${v} + " out of range for u16");`)
  }
  if (le) {
    c.write(`${c.buf}[${c.pos}] = ${v};`)
    c.write(`${c.buf}[${c.pos}+1] = (${v} >>> 8);`)
  } else {
    c.write(`${c.buf}[${c.pos}] = (${v} >>> 8);`)
    c.write(`${c.buf}[${c.pos}+1] = ${v};`)
  }
  c.write(`${c.pos} += 2;`)
}

const f16 = (_opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setFloat16(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
}

const i32 = (opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < -2147483648 || ${v} > 2147483647) throw new Error("Value " + ${v} + " out of range for i32");`)
  }
  if (le) {
    c.write(`${c.buf}[${c.pos}] = ${v};`)
    c.write(`${c.buf}[${c.pos}+1] = (${v} >> 8);`)
    c.write(`${c.buf}[${c.pos}+2] = (${v} >> 16);`)
    c.write(`${c.buf}[${c.pos}+3] = (${v} >> 24);`)
  } else {
    c.write(`${c.buf}[${c.pos}] = (${v} >> 24);`)
    c.write(`${c.buf}[${c.pos}+1] = (${v} >> 16);`)
    c.write(`${c.buf}[${c.pos}+2] = (${v} >> 8);`)
    c.write(`${c.buf}[${c.pos}+3] = ${v};`)
  }
  c.write(`${c.pos} += 4;`)
}

const u32 = (opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < 0 || ${v} > 4294967295) throw new Error("Value " + ${v} + " out of range for u32");`)
  }
  if (le) {
    c.write(`${c.buf}[${c.pos}] = ${v};`)
    c.write(`${c.buf}[${c.pos}+1] = (${v} >>> 8);`)
    c.write(`${c.buf}[${c.pos}+2] = (${v} >>> 16);`)
    c.write(`${c.buf}[${c.pos}+3] = (${v} >>> 24);`)
  } else {
    c.write(`${c.buf}[${c.pos}] = (${v} >>> 24);`)
    c.write(`${c.buf}[${c.pos}+1] = (${v} >>> 16);`)
    c.write(`${c.buf}[${c.pos}+2] = (${v} >>> 8);`)
    c.write(`${c.buf}[${c.pos}+3] = ${v};`)
  }
  c.write(`${c.pos} += 4;`)
}

const f32 = (_opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setFloat32(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
}

const i64 = (_opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['BigNum']) => {
  c.write(`${c.view}.setBigInt64(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
}

const u64 = (_opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['BigNum']) => {
  c.write(`${c.view}.setBigUint64(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
}

const f64 = (_opts: EncoderOptions, le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setFloat64(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
}

// ==========================================
// VarInt
// ==========================================
const varint = (opts: EncoderOptions) => () => (c: JitContext, v: JitKernel['Num']) => {
  if (opts.strictRange) {
    c.write(`if (${v} < 0) throw new Error("VarInt must be non-negative");`)
  }

  // We need a local mutable variable for 'v' to modify it in loop
  const val = c.var('val')
  c.write(`let ${val} = ${v};`)

  c.write(`while (${val} > 127) {`)
  c.write(`  ${c.buf}[${c.pos}] = (${val} & 127) | 128;`)
  c.write(`  ${c.pos}++;`)
  c.write(`  ${val} = Math.floor(${val} / 128);`)
  c.write(`}`)
  c.write(`${c.buf}[${c.pos}] = ${val};`)
  c.write(`${c.pos}++;`)
}

const encoder = new TextEncoder()
const str = () => (c: JitContext, v: string) => {
  const enc = c.import('encoder', encoder)

  // Use a fixed reservation for the length prefix (4 bytes)
  // We save the current position to write the length later
  const startPos = c.var('start')
  c.write(`const ${startPos} = ${c.pos};`)
  c.write(`${c.pos} += 4;`) // Advance past length prefix

  // Optimization: use encodeInto directly into the target buffer
  // This avoids allocating a temporary Uint8Array
  const res = c.var('res')

  c.write(`const ${res} = ${enc}.encodeInto(${v}, ${c.buf}.subarray(${c.pos}));`)

  // Go back and write the length (u32 BE)
  c.write(`${c.buf}[${startPos}] = (${res}.written >>> 24);`)
  c.write(`${c.buf}[${startPos}+1] = (${res}.written >>> 16);`)
  c.write(`${c.buf}[${startPos}+2] = (${res}.written >>> 8);`)
  c.write(`${c.buf}[${startPos}+3] = ${res}.written;`)

  // Advance position by bytes written
  c.write(`${c.pos} += ${res}.written;`)
}

const bytes = () => (c: JitContext, v: JitKernel['Bytes']) => {
  // Write length (u32 BE)
  const len = `${v}.length`
  c.write(`${c.buf}[${c.pos}] = (${len} >>> 24);`)
  c.write(`${c.buf}[${c.pos}+1] = (${len} >>> 16);`)
  c.write(`${c.buf}[${c.pos}+2] = (${len} >>> 8);`)
  c.write(`${c.buf}[${c.pos}+3] = ${len};`)
  c.write(`${c.pos} += 4;`)

  // Write bytes
  c.write(`${c.buf}.set(${v}, ${c.pos});`)
  c.write(`${c.pos} += ${len};`)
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

const list =
  (_opts: EncoderOptions) =>
  (inner: (c: JitContext, v: any) => void, listOpts?: ListOptions) =>
  (c: JitContext, v: any[]) => {
    const len = c.access(v, 'length')
    const i = c.var('i')

    // Write Length
    if (listOpts?.varint) {
      // Inline varint write for length
      const tempLen = c.var('len')
      c.write(`let ${tempLen} = ${len};`)
      c.write(`while (${tempLen} > 127) {`)
      c.write(`  ${c.buf}[${c.pos}] = (${tempLen} & 127) | 128;`)
      c.write(`  ${c.pos}++;`)
      c.write(`  ${tempLen} = Math.floor(${tempLen} / 128);`)
      c.write(`}`)
      c.write(`${c.buf}[${c.pos}] = ${tempLen};`)
      c.write(`${c.pos}++;`)
    } else {
      // u32 BE for length
      c.write(`${c.buf}[${c.pos}] = (${len} >>> 24);`)
      c.write(`${c.buf}[${c.pos}+1] = (${len} >>> 16);`)
      c.write(`${c.buf}[${c.pos}+2] = (${len} >>> 8);`)
      c.write(`${c.buf}[${c.pos}+3] = ${len};`)
      c.write(`${c.pos} += 4;`)
    }

    // Loop
    c.write(`for (let ${i} = 0; ${i} < ${len}; ${i}++) {`)
    inner(c, `${v}[${i}]`)
    c.write(`}`)
  }
