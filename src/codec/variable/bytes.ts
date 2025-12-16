import { CompileOptions, Cursor, Codec } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'
import { JitContext } from '../../jit.js'

export const bytes = (): Codec<Uint8Array> => ({
  name: 'bytes',
  runtime: (opts: CompileOptions) => ({
    write:
      opts.target === 'node'
        ? (c: Cursor, val: Uint8Array) => {
            // @ts-ignore
            c.buffer.writeUInt32BE(val.length, c.pos)
            c.pos += 4
            // @ts-ignore
            c.buffer.set(val, c.pos)
            c.pos += val.length
          }
        : (c: Cursor, val: Uint8Array) => {
            c.view.setUint32(c.pos, val.byteLength, false) // BE
            c.pos += 4
            c.buf.set(val, c.pos)
            c.pos += val.byteLength
          },
    read:
      opts.target === 'node'
        ? (c: Cursor) => {
            // @ts-ignore
            const len = c.buffer.readUInt32BE(c.pos)
            c.pos += 4

            if (opts.maxBytesLength !== undefined && len > opts.maxBytesLength) {
              fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${opts.maxBytesLength}`, c.pos)
            }

            // @ts-ignore
            const v = c.buffer.subarray(c.pos, c.pos + len)
            c.pos += len
            return v
          }
        : (c: Cursor) => {
            const len = c.view.getUint32(c.pos, false) // BE
            c.pos += 4

            if (opts.maxBytesLength !== undefined && len > opts.maxBytesLength) {
              fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${opts.maxBytesLength}`, c.pos)
            }

            const v = c.buf.slice(c.pos, c.pos + len)
            c.pos += len
            return v
          },
    size: (_c: Cursor, val: Uint8Array) => 4 + val.byteLength,
  }),
  jit: (opts: CompileOptions) => ({
    write: (c: JitContext, v: string) => {
      c.stmt`${c.buf}[${c.pos}] = (${v}.length >>> 24)`
      c.stmt`${c.buf}[${c.pos}+1] = (${v}.length >>> 16)`
      c.stmt`${c.buf}[${c.pos}+2] = (${v}.length >>> 8)`
      c.stmt`${c.buf}[${c.pos}+3] = ${v}.length`
      c.stmt`${c.pos} += 4`

      c.stmt`${c.buf}.set(${v}, ${c.pos})`
      c.stmt`${c.pos} += ${v}.length`
    },
    read: (c: JitContext) => {
      const len = c.def`((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0`
      c.advance(4)

      if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
        c.check(`${len} > ${opts.maxBytesLength}`, `Bytes length exceeds max ${opts.maxBytesLength}`)
      }

      const v = c.def`${c.buf}.slice(${c.pos}, ${c.pos} + ${len})`
      c.assign(c.pos, `${c.pos} + ${len}`)
      return v
    },
    size: () => '0',
  }),
})
