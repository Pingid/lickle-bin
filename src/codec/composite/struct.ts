import { Codec, Cursor, FixedSize, isFixedSize, CompileOptions } from '../../types.js'
import { JitContext } from '../../jit.js'
import { ctx } from '../../error.js'

type StructShape = Record<string, Codec<any>>
type InferStruct<S extends StructShape> = { [K in keyof S]: S[K] extends Codec<infer U> ? U : never }
type Prettify<T> = { [K in keyof T]: T[K] } & {}

export type FixedSizeStruct<S extends StructShape> = FixedSize<Prettify<InferStruct<S>>> & { shape: S }
export type Struct<S extends StructShape> = Codec<Prettify<InferStruct<S>>> & { shape: S }

export const struct: {
  <S extends Record<string, FixedSize<any>>>(shape: S): FixedSizeStruct<S>
  <S extends Record<string, Codec<any>>>(shape: S): Struct<S>
} = (shape: Record<string, Codec<any>>) => {
  const keys = Object.keys(shape)
  let isFixed = true
  let size = 0

  const fields = keys.map((key) => {
    if (isFixed && isFixedSize(shape[key]!)) {
      size += shape[key]!.size
    } else isFixed = false
    return { key, codec: shape[key]! }
  })

  const codec: Codec<any> = {
    name: 'struct',
    runtime: (opts: CompileOptions) => {
      const coders = fields.map((f) => ({ key: f.key, coder: f.codec.runtime(opts) }))

      const write = opts.debug
        ? (c: Cursor, val: Record<string, any>) => {
            for (let i = 0; i < coders.length; i++) {
              const { key, coder } = coders[i]!
              ctx(key, () => coder.write(c, val[key]))
            }
          }
        : (c: Cursor, val: Record<string, any>) => {
            for (let i = 0; i < coders.length; i++) {
              const { key, coder } = coders[i]!
              coder.write(c, val[key])
            }
          }

      const read = opts.debug
        ? (c: Cursor) => {
            const res: any = {}
            for (let i = 0; i < coders.length; i++) {
              const { key, coder } = coders[i]!
              ctx(key, () => {
                res[key] = coder.read(c)
              })
            }
            return res
          }
        : optimizedStruct(coders.map((c) => ({ key: c.key, decode: c.coder.read })))

      let sizeFn: (c: Cursor, val: any) => number
      if (isFixed) {
        sizeFn = () => size
      } else {
        const fieldSizers = fields.map((f) => {
          if (isFixedSize(f.codec)) {
            return { key: f.key, size: f.codec.size }
          }
          return { key: f.key, coder: f.codec.runtime(opts) }
        })

        sizeFn = (c: Cursor, val: Record<string, any>) => {
          let sum = 0
          for (let i = 0; i < fieldSizers.length; i++) {
            const f = fieldSizers[i]!
            if ('size' in f) {
              sum += f.size
            } else {
              sum += f.coder.size(c, val[f.key])
            }
          }
          return sum
        }
      }

      return { write, read, size: sizeFn }
    },

    jit: (opts: CompileOptions) => {
      const coders = fields.map((f) => ({ key: f.key, coder: f.codec.jit(opts) }))

      const write = (c: JitContext, valVar: string) => {
        for (let i = 0; i < coders.length; i++) {
          const { key, coder } = coders[i]!
          const prop = c.access(valVar, key)
          coder.write(c, prop)
        }
      }

      const read = (c: JitContext) => {
        if (fields.length > 5) {
          const result = c.def`{}`
          for (let i = 0; i < coders.length; i++) {
            const { key, coder } = coders[i]!
            const val = coder.read(c)
            const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`
            c.stmt`${result}.${safeKey} = ${val}`
          }
          return result
        }

        // Fast Path: Object Literal for small structs
        const vars: string[] = []
        for (let i = 0; i < coders.length; i++) {
          const { coder } = coders[i]!
          vars.push(coder.read(c))
        }

        const fieldParts = keys
          .map((key, i) => {
            const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`
            return `${safeKey}: ${vars[i]}`
          })
          .join(', ')

        return c.def`{ ${fieldParts} }`
      }

      return { write, read, size: () => '0' }
    },
  }

  if (isFixed) (codec as unknown as FixedSizeStruct<Record<string, any>>).size = size

  return codec as any
}

const optimizedStruct = (fields: { key: string; decode: (c: Cursor) => any }[]) => {
  const len = fields.length

  if (len === 1) {
    const f0 = fields[0]!
    return (c: Cursor) => {
      const r: any = {}
      r[f0.key] = f0.decode(c)
      return r
    }
  }

  if (len === 2) {
    const [f0, f1] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      return r
    }
  }

  if (len === 3) {
    const [f0, f1, f2] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      r[f2!.key] = f2!.decode(c)
      return r
    }
  }

  if (len === 4) {
    const [f0, f1, f2, f3] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      r[f2!.key] = f2!.decode(c)
      r[f3!.key] = f3!.decode(c)
      return r
    }
  }

  if (len === 5) {
    const [f0, f1, f2, f3, f4] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      r[f2!.key] = f2!.decode(c)
      r[f3!.key] = f3!.decode(c)
      r[f4!.key] = f4!.decode(c)
      return r
    }
  }

  if (len === 6) {
    const [f0, f1, f2, f3, f4, f5] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      r[f2!.key] = f2!.decode(c)
      r[f3!.key] = f3!.decode(c)
      r[f4!.key] = f4!.decode(c)
      r[f5!.key] = f5!.decode(c)
      return r
    }
  }

  if (len === 7) {
    const [f0, f1, f2, f3, f4, f5, f6] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      r[f2!.key] = f2!.decode(c)
      r[f3!.key] = f3!.decode(c)
      r[f4!.key] = f4!.decode(c)
      r[f5!.key] = f5!.decode(c)
      r[f6!.key] = f6!.decode(c)
      return r
    }
  }

  if (len === 8) {
    const [f0, f1, f2, f3, f4, f5, f6, f7] = fields
    return (c: Cursor) => {
      const r: any = {}
      r[f0!.key] = f0!.decode(c)
      r[f1!.key] = f1!.decode(c)
      r[f2!.key] = f2!.decode(c)
      r[f3!.key] = f3!.decode(c)
      r[f4!.key] = f4!.decode(c)
      r[f5!.key] = f5!.decode(c)
      r[f6!.key] = f6!.decode(c)
      r[f7!.key] = f7!.decode(c)
      return r
    }
  }

  // Fallback for larger structs
  return (c: Cursor) => {
    const result: any = {}
    for (let i = 0; i < len; i++) {
      const field = fields[i]!
      result[field.key] = field.decode(c)
    }
    return result
  }
}
