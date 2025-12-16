import { Codec, Cursor, FixedSize, isFixedSize, CompileOptions, JitCoder } from '../../types.js'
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

    jit: (opts: CompileOptions): JitCoder<any> => {
      const coders = fields.map((f) => ({ key: f.key, coder: f.codec.jit(opts) }))

      const write = (ctx: any, val: any) => {
        const { b } = ctx
        for (let i = 0; i < coders.length; i++) {
          const { key, coder } = coders[i]!
          const prop = b.prop(val, key)
          coder.write(ctx, prop)
        }
      }

      const read = (ctx: any) => {
        const { b } = ctx
        
        // Optim: If struct is small, use object literal?
        // JitBuilder doesn't support object literal easily.
        // We can create an object and assign properties.
        
        // const result = {}
        const result = b.let('result', b.raw('{}'))
        
        for (let i = 0; i < coders.length; i++) {
          const { key, coder } = coders[i]!
          const val = coder.read(ctx)
          b.assign(b.prop(result, key), val)
        }
        
        return result
      }
      
      const size = (ctx: any, val: any) => {
         const { b } = ctx
         let sum = b.literal(0)
         
         for (let i = 0; i < coders.length; i++) {
            const { key, coder } = coders[i]!
            const fieldVal = b.prop(val, key)
            // Accumulate size
            sum = b.add(sum, coder.size(ctx, fieldVal))
         }
         return sum
      }

      return { write, read, size }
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
