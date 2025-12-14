import { createCtx, JitContext, JitKernel } from './context.js'
import { utf8Length, varintLength } from '../utils.js'
import { Backend } from '../backend.js'

export const createSizer = (): Backend<JitContext, 'size', JitKernel> => {
  const result = 'size_accum'

  return {
    mode: 'size',
    bool: () => (c) => c.write(`${result} += 1;`),
    i8: () => (c) => c.write(`${result} += 1;`),
    u8: () => (c) => c.write(`${result} += 1;`),
    i16: () => (c) => c.write(`${result} += 2;`),
    u16: () => (c) => c.write(`${result} += 2;`),
    f16: () => (c) => c.write(`${result} += 2;`),
    i32: () => (c) => c.write(`${result} += 4;`),
    u32: () => (c) => c.write(`${result} += 4;`),
    f32: () => (c) => c.write(`${result} += 4;`),
    i64: () => (c) => c.write(`${result} += 8;`),
    u64: () => (c) => c.write(`${result} += 8;`),
    f64: () => (c) => c.write(`${result} += 8;`),

    varint: () => (c, v) => {
      const measure = c.import('varintLength', varintLength)
      c.write(`${result} += ${measure}(${v});`)
    },

    str: () => (c, v) => {
      const measure = c.import('utf8Length', utf8Length)
      c.write(`${result} += 4 + ${measure}(${v});`)
    },

    bytes: () => (c, v) => {
      c.write(`${result} += 4 + ${v}.byteLength;`)
    },

    struct: (shape) => (c, v) => {
      for (const key in shape) {
        const prop = c.access(v, key)
        shape[key]!(c, prop)
      }
    },

    list: (inner, opts) => (c, v) => {
      const len = c.access(v, 'length')
      const i = c.var('i')

      if (opts?.varint) {
        const measure = c.import('varintLength', varintLength)
        c.write(`${result} += ${measure}(${len});`)
      } else {
        c.write(`${result} += 4;`) // Length prefix
      }

      // Loop
      c.write(`for (let ${i} = 0; ${i} < ${len}; ${i}++) {`)
      inner(c, `${v}[${i}]`)
      c.write(`}`)
    },

    wrap: (internal) => {
      const c = createCtx()
      const inputVar = 'input'

      c.write(`let ${result} = 0;`)

      internal(c, inputVar as any)

      c.write(`return ${result};`)

      const code = c.body()
      const importKeys = Array.from(c.imports.keys())
      const importValues = Array.from(c.imports.values())

      const factory = new Function(
        ...importKeys,
        `return function JitSize(${inputVar}) {
          ${code}
        }`,
      )

      return factory(...importValues)
    },
  }
}
