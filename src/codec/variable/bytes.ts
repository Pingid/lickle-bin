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

      b.assign(b.at(c.buf, c.pos), b.shr(len, 24))
      b.assign(b.at(c.buf, b.add(c.pos, 1)), b.shr(len, 16))
      b.assign(b.at(c.buf, b.add(c.pos, 2)), b.shr(len, 8))
      b.assign(b.at(c.buf, b.add(c.pos, 3)), len)
      c.increment(4)
      b.exec(b.callMethod(c.buf, 'set', v, c.pos))
      c.increment(len)
    },
    read: ({ c, b }) => {
      // Read length 4 bytes BE
      const b0 = b.at(c.buf, c.pos)
      const b1 = b.at(c.buf, b.add(c.pos, 1))
      const b2 = b.at(c.buf, b.add(c.pos, 2))
      const b3 = b.at(c.buf, b.add(c.pos, 3))

      const len = b.let('len', b.or(b.or(b.shl(b0, 24), b.shl(b1, 16)), b.or(b.shl(b2, 8), b3)))
      // Force unsigned
      b.assign(len, b.shr(len, 0))

      c.increment(4)

      if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
        b.if(b.gt(len, opts.maxBytesLength), () => b.throw(`Bytes length exceeds max ${opts.maxBytesLength}`))
      }

      const end = b.add(c.pos, len)
      const v = b.def('v', b.callMethod(c.buf, 'slice', c.pos, end))

      b.assign(c.pos, end)

      return v as any // Ref<Uint8Array>
    },
    size: ({ b }, v) => b.add(4, b.prop(v, 'byteLength')),
  }),
})
