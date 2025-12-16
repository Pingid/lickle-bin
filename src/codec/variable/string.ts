import { CompileOptions, Cursor, Codec } from '../../types.js'
import { genericUtf8Length } from '../../utils.js'
import { ErrorCode, fail } from '../../error.js'
import { JitContext } from '../../jit.js'

export const str = (): Codec<string> => ({
  name: 'str',
  runtime: (opts: CompileOptions) => {
    const enc = new TextEncoder()
    const dec = new TextDecoder()

    const write =
      opts.target === 'node'
        ? (c: Cursor, val: string) => {
            const len = c.buffer.write(val, c.pos + 4, 'utf8')
            c.buffer.writeUInt32BE(len, c.pos)
            c.pos += 4 + len
          }
        : (c: Cursor, val: string) => {
            const encoded = enc.encode(val)
            c.view.setUint32(c.pos, encoded.length, false) // BE
            c.pos += 4
            c.buf.set(encoded, c.pos)
            c.pos += encoded.length
          }

    const read =
      opts.target === 'node'
        ? (c: Cursor) => {
            const len = c.buffer.readUInt32BE(c.pos)
            c.pos += 4

            if (opts.maxBytesLength !== undefined && len > opts.maxBytesLength) {
              fail(ErrorCode.OVERFLOW, `String length ${len} exceeds max ${opts.maxBytesLength}`, c.pos)
            }

            const v = c.buffer.toString('utf8', c.pos, c.pos + len)
            c.pos += len
            return v
          }
        : (c: Cursor) => {
            const len = c.view.getUint32(c.pos, false) // BE
            c.pos += 4

            if (opts.maxBytesLength !== undefined && len > opts.maxBytesLength) {
              fail(ErrorCode.OVERFLOW, `String length ${len} exceeds max ${opts.maxBytesLength}`, c.pos)
            }

            const v = dec.decode(c.buf.subarray(c.pos, c.pos + len))
            c.pos += len
            return v
          }

    const size =
      opts.target === 'node'
        ? (_c: Cursor, val: string) => 4 + Buffer.byteLength(val, 'utf-8')
        : (_c: Cursor, val: string) => 4 + genericUtf8Length(val)

    return { write, read, size }
  },
  jit: (opts: CompileOptions) => ({
    write: (c: JitContext, v: string) => {
      const startPos = c.def`${c.pos}`
      c.advance(4)

      let written = c.var('written')

      if (opts.target === 'bun') {
        c.stmt`${written} = ${c.buf}.utf8Write ? ${c.buf}.utf8Write(${v}, ${c.pos}) : ${c.buf}.write(${v}, ${c.pos})`
      } else if (opts.target === 'node') {
        c.stmt`${written} = ${c.buf}.write(${v}, ${c.pos})`
      } else {
        const enc = c.use('encoder')
        c.stmt`${written} = ${enc}.encodeInto(${v}, ${c.buf}.subarray(${c.pos})).written`
      }

      c.stmt`${c.buf}[${startPos}] = (${written} >>> 24)`
      c.stmt`${c.buf}[${startPos}+1] = (${written} >>> 16)`
      c.stmt`${c.buf}[${startPos}+2] = (${written} >>> 8)`
      c.stmt`${c.buf}[${startPos}+3] = ${written}`

      c.stmt`${c.pos} += ${written}`
    },
    read: (c: JitContext) => {
      const len = c.def`((${c.buf}[${c.pos}] << 24) | (${c.buf}[${c.pos}+1] << 16) | (${c.buf}[${c.pos}+2] << 8) | ${c.buf}[${c.pos}+3]) >>> 0`
      c.advance(4)

      if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
        c.check(`${len} > ${opts.maxBytesLength}`, `String length exceeds max ${opts.maxBytesLength}`)
      }

      if (opts.target === 'node') {
        const v = c.def`${c.buf}.toString('utf8', ${c.pos}, ${c.pos} + ${len})`
        c.assign(c.pos, `${c.pos} + ${len}`)
        return v
      }

      const dec = c.use('decoder')
      const v = c.def`${dec}.decode(${c.buf}.subarray(${c.pos}, ${c.pos} + ${len}))`
      c.assign(c.pos, `${c.pos} + ${len}`)
      return v
    },
    size: () => '0',
  }),
})
