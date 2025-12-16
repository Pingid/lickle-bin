import { CompileOptions, ListOptions, Codec, Cursor, FixedSize } from '../../types.js'
import { varint, varintLength } from '../variable/varint.js'
import { ctx, ErrorCode, fail } from '../../error.js'
import { u32 } from '../primitives/int.js'

export const list = <T>(inner: Codec<T>, listOpts?: ListOptions): Codec<T[]> => {
  const codec: Codec<T[]> = {
    name: `list<${inner.name}>`,
    runtime: (opts: CompileOptions) => {
      const lenCodec = listOpts?.varint ? varint() : u32()
      const lenCoder = lenCodec.runtime(opts)
      const innerCoder = inner.runtime(opts)
      const maxLen = opts.maxListLength

      const write = opts.debug
        ? (c: Cursor, val: T[]) => {
            const len = val.length
            lenCoder.write(c, len)
            for (let i = 0; i < len; i++) {
              ctx(i, () => innerCoder.write(c, val[i]!))
            }
          }
        : (c: Cursor, val: T[]) => {
            const len = val.length
            lenCoder.write(c, len)
            for (let i = 0; i < len; i++) innerCoder.write(c, val[i]!)
          }

      const read = opts.debug
        ? (c: Cursor) => {
            const len = lenCoder.read(c)
            if (maxLen !== undefined && len > maxLen) {
              fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${maxLen}`, c.pos)
            }
            const arr = new Array(len)
            for (let i = 0; i < len; i++) {
              ctx(i, () => (arr[i] = innerCoder.read(c)))
            }
            return arr
          }
        : (c: Cursor) => {
            const len = lenCoder.read(c)
            if (maxLen !== undefined && len > maxLen) {
              fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${maxLen}`, c.pos)
            }
            const arr = new Array(len)
            for (let i = 0; i < len; i++) {
              arr[i] = innerCoder.read(c)
            }
            return arr
          }

      let size: (c: Cursor, val: T[]) => number
      if ('size' in inner) {
        const itemSize = (inner as FixedSize<any>).size
        size = (_c: Cursor, val: T[]) => {
          let sum = listOpts?.varint ? varintLength(val.length) : 4
          sum += val.length * itemSize
          return sum
        }
      } else {
        size = (c: Cursor, val: T[]) => {
          let sum = listOpts?.varint ? varintLength(val.length) : 4
          for (let i = 0; i < val.length; i++) {
            sum += innerCoder.size(c, val[i]!)
          }
          return sum
        }
      }

      return { write, read, size }
    },

    jit: (opts: CompileOptions) => {
      const innerJit = inner.jit(opts)
      const lenCodec = listOpts?.varint ? varint() : u32()
      const lenJit = lenCodec.jit(opts)

      const write = (ctx: any, val: any) => {
        const { b } = ctx
        const len = b.prop(val, 'length')
        
        lenJit.write(ctx, len)

        b.for(len, (i) => {
            const item = b.at(val, i)
            innerJit.write(ctx, item)
        })
      }

      const read = (ctx: any) => {
        const { c, b } = ctx
        
        const len = lenJit.read(ctx)

        if (opts.maxListLength !== undefined && opts.maxListLength < Infinity) {
          b.if(b.gt(len, opts.maxListLength), () => {
            b.throw('Max list length exceeded')
          })
        }

        // const arr = new Array(len)
        // b.literal(Array) doesn't work.
        // b.global('Array') works.
        // b.new(Array, len)? JitBuilder doesn't have `new`.
        // I can add `new` to JitBuilder or use `raw`.
        // Or just `[]` and push? `new Array(len)` is better for sizing.
        
        // I'll add `new` to JitBuilder or use raw `new Array(...)`.
        const arr = b.let('arr', b.raw(`new Array(${len})`))

        b.for(len, (i) => {
          const item = innerJit.read(ctx)
          b.assign(b.at(arr, i), item)
        })
        
        return arr
      }
      
      const size = (ctx: any, val: any) => {
          const { b } = ctx
          const len = b.prop(val, 'length')
          
          let sum = lenJit.size(ctx, len)
          
          // If fixed size, multiply
          if (isFixedSize(inner)) {
             sum = b.add(sum, b.mul(len, inner.size))
          } else {
             // Loop and sum
             b.for(len, (i) => {
                 const item = b.at(val, i)
                 b.assign(sum, b.add(sum, innerJit.size(ctx, item)))
             })
          }
          return sum
      }

      return { write, read, size }
    },
  }

  return codec
}
