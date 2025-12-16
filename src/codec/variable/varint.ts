import { CompileOptions, Cursor, Codec } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'
import { JitContext } from '../../jit.js'

export const varint = (): Codec<number> => ({
  name: 'varint',
  runtime: (_opts: CompileOptions) => ({
    write: (c: Cursor, val: number) => {
      if (val < 0) fail(ErrorCode.OVERFLOW, `VarInt must be non-negative, got ${val}`)
      while (val > 127) {
        c.view.setUint8(c.pos, (val & 127) | 128)
        c.pos += 1
        val = Math.floor(val / 128)
      }
      c.view.setUint8(c.pos, val)
      c.pos += 1
    },
    read: (c: Cursor) => {
      let result = 0
      let shift = 0
      while (true) {
        const byte = c.view.getUint8(c.pos)
        c.pos += 1
        result += (byte & 0x7f) * 2 ** shift
        if ((byte & 0x80) === 0) break
        shift += 7
      }
      return result
    },
    size: (_c: Cursor, val: number) => varintLength(val),
  }),
  jit: (opts: CompileOptions) => ({
    write: (c: JitContext, v: string) => {
      if (opts.strictRange) c.check(`${v} < 0`, 'VarInt must be non-negative')
      jitVarintWrite(c, v)
    },
    read: (_c: JitContext) => jitVarintRead(_c),
    size: () => '0',
  }),
})

export const varintLength = (v: number): number => {
  if (v < 128) return 1
  if (v < 16384) return 2
  if (v < 2097152) return 3
  if (v < 268435456) return 4
  if (v < 34359738368) return 5
  if (v < 4398046511104) return 6
  if (v < 562949953421312) return 7
  if (v < 72057594037927936) return 8
  return 9
}

export const jitVarintWrite = (c: JitContext, valVar: string) => {
  const v = c.let`${valVar}`
  c.block(`while (${v} > 127)`, () => {
    c.stmt`${c.buf}[${c.pos}] = (${v} & 127) | 128`
    c.advance(1)
    c.stmt`${v} = Math.floor(${v} / 128)`
  })
  c.stmt`${c.buf}[${c.pos}] = ${v}`
  c.advance(1)
}

export const jitVarintRead = (c: JitContext): string => {
  const v = c.let`0`
  const shift = c.let`0`
  c.block(`while(true)`, () => {
    const b = c.def`${c.buf}[${c.pos}]`
    c.advance(1)
    c.stmt`${v} += (${b} & 0x7f) * (2 ** ${shift})`
    c.stmt`if ((${b} & 0x80) === 0) break`
    c.stmt`${shift} += 7`
  })
  return v
}
