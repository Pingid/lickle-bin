import { CompileOptions, Cursor, FixedSize, JitCoder, RuntimeCoder } from '../../types.js'

export const bool = (): FixedSize<boolean> => ({
  name: 'bool',
  size: 1,
  runtime: (_opts: CompileOptions) => runtime,
  jit: (_opts) => jit,
})

const jit: JitCoder<boolean> = {
  write: ({ c, b }, v) => {
    b.assign(b.at(c.buf, c.pos), b.ternary(v, 1, 0))
    c.increment(1)
  },
  read: ({ c, b }) => {
    // const v = c.buf[c.pos] !== 0
    const val = b.def('val', b.neq(b.at(c.buf, c.pos), 0))
    c.increment(1)
    return val
  },
  size: ({ b }) => b.literal(1),
}

const runtime: RuntimeCoder<boolean> = {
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
