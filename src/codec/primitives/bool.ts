import { Coder, CompileOptions, Cursor, FixedSize } from '../../types.js'
import { JitContext } from '../../jit.js'

const runtime: Coder<boolean, Cursor, number> = {
  write: (c: Cursor, val: boolean) => {
    c.buf[c.pos] = val ? 1 : 0
    c.pos += 1
  },
  read: (c: Cursor) => {
    const v = c.buf[c.pos] !== 0
    c.pos += 1
    return v
  },
  size: () => 1,
}

const jit: Coder<string, JitContext, string> = {
  write: (c: JitContext, v: string) => {
    c.stmt`${c.buf}[${c.pos}] = ${v} ? 1 : 0`
    c.advance(1)
  },
  read: (c: JitContext) => {
    const v = c.def`${c.buf}[${c.pos}] !== 0`
    c.advance(1)
    return v
  },
  size: () => '1',
}

export const bool = (): FixedSize<boolean> => ({
  name: 'bool',
  size: 1,
  runtime: (_opts: CompileOptions) => runtime,
  jit: (_opts) => jit,
})
