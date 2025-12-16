import { CompileOptions, ListOptions, Codec, Cursor, FixedSize } from '../../types.js'
import { varint, varintLength, jitVarintRead, jitVarintWrite } from '../variable/varint.js'
import { ctx, ErrorCode, fail } from '../../error.js'
import { u32 } from '../primitives/int.js'
import { JitContext } from '../../jit.js'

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

      const write = (c: JitContext, val: string) => {
        const len = c.def`${val}.length`

        if (listOpts?.varint) {
          jitVarintWrite(c, len)
        } else {
          c.stmt`${c.buf}[${c.pos}] = (${len} >>> 24)`
          c.stmt`${c.buf}[${c.pos}+1] = (${len} >>> 16)`
          c.stmt`${c.buf}[${c.pos}+2] = (${len} >>> 8)`
          c.stmt`${c.buf}[${c.pos}+3] = ${len}`
          c.advance(4)
        }

        c.loop(len, (i) => innerJit.write(c, `${val}[${i}]`))
      }

      const read = (c: JitContext) => {
        let len: string

        if (listOpts?.varint) {
          len = jitVarintRead(c)
        } else {
          len = c.def`((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0`
          c.advance(4)
        }

        if (opts.maxListLength !== undefined && opts.maxListLength < Infinity) {
          c.check(`${len} > ${opts.maxListLength}`, 'Max list length exceeded')
        }

        const arr = c.def`new Array(${len})`

        c.loop(len, (i) => {
          const item = innerJit.read(c)
          c.stmt`${arr}[${i}] = ${item}`
        })
        return arr
      }

      return { write, read, size: () => '0' }
    },
  }

  return codec
}
