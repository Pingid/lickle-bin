import { Codec, Cursor, FixedSize, isFixedSize, CompileOptions } from '../../types.js'
import { JitContext } from '../../jit.js'
import { ctx } from '../../error.js'

type InferTuple<S extends Codec<any>[]> = { [K in keyof S]: S[K] extends Codec<infer U> ? U : never }

export const tuple: {
  <const S extends FixedSize<any>[]>(items: S): FixedSize<InferTuple<S>> & { shape: S }
  <const S extends Codec<any>[]>(items: S): Codec<InferTuple<S>> & { shape: S }
} = (items: Codec<any>[]) => {
  const codec: Codec<any[]> = {
    name: 'tuple',
    runtime: (opts: CompileOptions) => {
      const coders = items.map((c) => c.runtime(opts))

      const write = opts.debug
        ? (c: Cursor, val: any[]) => {
            for (let i = 0; i < coders.length; i++) {
              ctx(i, () => coders[i]!.write(c, val[i]))
            }
          }
        : (c: Cursor, val: any[]) => {
            for (let i = 0; i < coders.length; i++) {
              coders[i]!.write(c, val[i])
            }
          }

      const read = opts.debug
        ? (c: Cursor) => {
            const res = new Array(coders.length)
            for (let i = 0; i < coders.length; i++) {
              ctx(i, () => (res[i] = coders[i]!.read(c)))
            }
            return res as any[]
          }
        : (c: Cursor) => {
            const res = new Array(coders.length)
            for (let i = 0; i < coders.length; i++) {
              res[i] = coders[i]!.read(c)
            }
            return res as any[]
          }

      const itemSizers = items.map((item) => {
        if (isFixedSize(item)) {
          return { size: item.size }
        }
        return { coder: item.runtime(opts) }
      })

      const size = (c: Cursor, val: any[]) => {
        let sum = 0
        for (let i = 0; i < itemSizers.length; i++) {
          const s = itemSizers[i]!
          if ('size' in s) {
            sum += s.size
          } else {
            sum += s.coder.size(c, val[i])
          }
        }
        return sum
      }

      return { write, read, size }
    },

    jit: (opts: CompileOptions) => {
      const coders = items.map((f) => f.jit(opts))

      const write = (c: JitContext, valVar: string) => {
        for (let i = 0; i < coders.length; i++) {
          const inline = coders[i]!
          inline.write(c, `${valVar}[${i}]`)
        }
      }

      const read = (c: JitContext) => {
        const arr = c.def`new Array(${coders.length})`
        for (let i = 0; i < coders.length; i++) {
          const inline = coders[i]!
          const val = inline.read(c)
          c.stmt`${arr}[${i}] = ${val}`
        }
        return arr
      }

      return { write, read, size: () => '0' }
    },
  }

  // Calculate fixed size if applicable
  let fixedSize = 0
  let isFixed = true
  for (const item of items) {
    if (isFixedSize(item)) {
      fixedSize += item.size
    } else {
      isFixed = false
      break
    }
  }

  if (isFixed) {
    ;(codec as unknown as FixedSize<any>).size = fixedSize
  }

  return codec as any
}
