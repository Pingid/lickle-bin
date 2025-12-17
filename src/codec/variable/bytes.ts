import { CompileOptions, Cursor, Codec } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'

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
    write: ({ c, b }, v) => {
      // Length is 4 bytes BE
      const len = b.prop(v, 'length')

      b.assign(b.at(c.buffer('array'), c.pos), b.op(len, '>>>', 24))
      b.assign(b.at(c.buffer('array'), b.op(c.pos, '+', 1)), b.op(len, '>>>', 16))
      b.assign(b.at(c.buffer('array'), b.op(c.pos, '+', 2)), b.op(len, '>>>', 8))
      b.assign(b.at(c.buffer('array'), b.op(c.pos, '+', 3)), len)
      c.increment(4)
      b.exec(b.callMethod(c.buffer('array'), 'set', v, c.pos))
      c.increment(len)
    },
    read: ({ c, b }) => {
      // Read length 4 bytes BE
      const b0 = b.at(c.buffer('array'), c.pos)
      const b1 = b.at(c.buffer('array'), b.op(c.pos, '+', 1))
      const b2 = b.at(c.buffer('array'), b.op(c.pos, '+', 2))
      const b3 = b.at(c.buffer('array'), b.op(c.pos, '+', 3))

      const len = b.let(
        'len',
        b.op(b.op(b.op(b0, '<<', 24), '|', b.op(b1, '<<', 16)), '|', b.op(b.op(b2, '<<', 8), '|', b3)),
      )
      // Force unsigned
      b.assign(len, b.op(len, '>>>', 0))

      c.increment(4)

      if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
        b.if(b.op(len, '>', opts.maxBytesLength as number), () =>
          b.throw(`Bytes length exceeds max ${opts.maxBytesLength}`),
        )
      }

      const end = b.op(c.pos, '+', len)
      const v = b.def('v', b.callMethod(c.buffer('array'), 'slice', c.pos, end))

      b.assign(c.pos, end)

      return v as any // Ref<Uint8Array>
    },
    size: ({ b }, v) => b.op(4, '+', b.prop(v, 'byteLength')),
  }),
})
