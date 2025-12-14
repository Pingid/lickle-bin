import { createCtx, JitContext, JitKernel } from './context.js'
import { utf8Length, varintLength } from '../utils.js'
import { Backend } from '../backend.js'

export const createSizer = (): Backend<JitContext, 'size', JitKernel> => {
  const result = 'size_accum'

  return {
    mode: 'size',
    bool: () => () => (c: JitContext) => c.stmt`${result} += 1`,
    i8: () => () => (c: JitContext) => c.stmt`${result} += 1`,
    u8: () => () => (c: JitContext) => c.stmt`${result} += 1`,

    i16: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 2`,
    u16: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 2`,
    f16: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 2`,

    i32: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 4`,
    u32: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 4`,
    f32: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 4`,

    i64: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 8`,
    u64: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 8`,
    f64: (_le?: boolean) => (c: JitContext) => c.stmt`${result} += 8`,

    varint: () => () => (c: JitContext, v: string) =>
      c.stmt`${result} += ${c.import('varintLength', varintLength)}(${v})`,

    str: () => (c, v) => c.stmt`${result} += 4 + ${c.import('utf8Length', utf8Length)}(${v})`,
    bytes: () => (c, v) => c.stmt`${result} += 4 + ${v}.byteLength`,

    struct: (shape) => (c, v) => {
      for (const key in shape) {
        const prop = c.access(v, key)
        shape[key]!(c, prop)
      }
    },

    tuple: (items: any[]) => (c: JitContext, v: string) => {
      for (let i = 0; i < items.length; i++) {
        items[i](c, `${v}[${i}]`)
      }
    },

    list: (inner, opts) => (c, v) => {
      const len = c.access(v, 'length')

      if (opts?.varint) {
        const measure = c.import('varintLength', varintLength)
        c.stmt`${result} += ${measure}(${len})`
      } else {
        c.stmt`${result} += 4`
      }

      c.loop(len, (i) => {
        inner(c, `${v}[${i}]`)
      })
    },

    wrap: (internal) => {
      const c = createCtx('buf')
      const inputVar = 'input'

      c.stmt`let ${result} = 0`

      internal(c, inputVar as any)

      c.stmt`return ${result}`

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
