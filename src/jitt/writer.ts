import { Backend, DEFAULT_ENCODER_OPTIONS, EncoderOptions } from '../backend.js'
import { createCtx, JitContext, JitKernel } from './context.js'

export const createWriter = (userOpts?: EncoderOptions, _size?: number): Backend<JitContext, 'write', JitKernel> => {
  return {
    mode: 'write',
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
    str,

    struct: (shape) => (c, v) => {
      for (const key in shape) {
        // v is the variable name of the struct instance
        const prop = c.access(v, key)
        shape[key]!(c, prop)
      }
    },

    list: (inner) => (c, v) => {
      const len = c.access(v, 'length')
      const i = c.var('i')

      // Write Length
      c.write(`${c.view}.setUint32(${c.pos}, ${len}, false);`)
      c.write(`${c.pos} += 4;`)

      // Loop
      c.write(`for (let ${i} = 0; ${i} < ${len}; ${i}++) {`)
      inner(c, `${v}[${i}]`)
      c.write(`}`)
    },

    wrap: (internal) => {
      const c = createCtx()
      const inputVar = 'input'
      c.write(`const ${c.view} = new DataView(${c.buf}.buffer, ${c.buf}.byteOffset, ${c.buf}.byteLength);`)
      internal(c, inputVar as any)
      c.write(`return ${c.pos};`)
      const code = c.body()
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

const bool = () => (c: JitContext, v: JitKernel['Bool']) => {
  c.write(`${c.view}.setUint8(${c.pos}, ${v} ? 1 : 0);`)
  c.write(`${c.pos}++;`)
}

const i8 = () => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setInt8(${c.pos}, ${v});`)
  c.write(`${c.pos}++;`)
}

const u8 = () => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setUint8(${c.pos}, ${v});`)
  c.write(`${c.pos}++;`)
}

const i16 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setInt16(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
}

const u16 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setUint16(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
}

const f16 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setFloat16(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 2;`)
}

const i32 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setInt32(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
}

const u32 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setUint32(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
}

const f32 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setFloat32(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 4;`)
}

const i64 = (le?: boolean) => (c: JitContext, v: JitKernel['BigNum']) => {
  c.write(`${c.view}.setBigInt64(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
}

const u64 = (le?: boolean) => (c: JitContext, v: JitKernel['BigNum']) => {
  c.write(`${c.view}.setBigUint64(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
}

const f64 = (le?: boolean) => (c: JitContext, v: JitKernel['Num']) => {
  c.write(`${c.view}.setFloat64(${c.pos}, ${v}, ${!!le});`)
  c.write(`${c.pos} += 8;`)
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

  // Go back and write the length
  c.write(`${c.view}.setUint32(${startPos}, ${res}.written, false);`)

  // Advance position by bytes written
  c.write(`${c.pos} += ${res}.written;`)
}
