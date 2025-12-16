import { CompileOptions, Cursor, Codec } from '../../types.js'
import { genericUtf8Length } from '../../utils.js'
import { ErrorCode, fail } from '../../error.js'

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
            // @ts-ignore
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
    write: ({ c, b }, v) => {
      const startPos = b.let('startPos', c.pos)
      c.increment(4)

      const written = b.let('written', 0)

      if (opts.target === 'bun') {
        // Bun has utf8Write on Buffer which is faster
        const buf = c.buf as any
        const utf8Write = b.prop(buf, 'utf8Write')
        const callUtf8 = b.callMethod(buf, 'utf8Write', v, c.pos)
        const callWrite = b.callMethod(buf, 'write', v, c.pos)
        // Check if utf8Write exists
        b.assign(written, b.ternary(utf8Write, callUtf8, callWrite))
      } else if (opts.target === 'node') {
        b.assign(written, b.callMethod(c.buf as any, 'write', v, c.pos))
      } else {
        const enc = c.use('encoder')
        const sub = b.callMethod(c.buf, 'subarray', c.pos)
        const res = b.callMethod(enc, 'encodeInto', v, sub)
        b.assign(written, b.prop(res, 'written'))
      }

      // Write length at startPos
      b.assign(b.at(c.buf, startPos), b.shr(written, 24))
      b.assign(b.at(c.buf, b.add(startPos, 1)), b.shr(written, 16))
      b.assign(b.at(c.buf, b.add(startPos, 2)), b.shr(written, 8))
      b.assign(b.at(c.buf, b.add(startPos, 3)), written)

      c.increment(written)
    },
    read: ({ c, b }) => {
      // Read length 4 bytes BE
      const b0 = b.at(c.buf, c.pos)
      const b1 = b.at(c.buf, b.add(c.pos, 1))
      const b2 = b.at(c.buf, b.add(c.pos, 2))
      const b3 = b.at(c.buf, b.add(c.pos, 3))

      const len = b.let('len', b.or(
        b.or(b.shl(b0, 24), b.shl(b1, 16)),
        b.or(b.shl(b2, 8), b3)
      ))
      // Force unsigned
      b.assign(len, b.shr(len, 0))
      
      c.increment(4)

      if (opts.maxBytesLength !== undefined && opts.maxBytesLength < Infinity) {
        b.if(b.gt(len, opts.maxBytesLength), () => {
          b.throw(`String length exceeds max ${opts.maxBytesLength}`)
        })
      }

      if (opts.target === 'node') {
        const end = b.add(c.pos, len)
        const v = b.def('v', b.callMethod(c.buf as any, 'toString', b.literal('utf8'), c.pos, end))
        b.assign(c.pos, end)
        return v as any
      }

      const dec = c.use('decoder')
      const end = b.add(c.pos, len)
      const sub = b.callMethod(c.buf, 'subarray', c.pos, end)
      const v = b.def('v', b.callMethod(dec, 'decode', sub))
      b.assign(c.pos, end)
      return v as any
    },
    size: ({ b }, v) => {
        if (opts.target === 'node') {
            const Buf = b.global('Buffer')
            return b.add(4, b.callMethod(Buf, 'byteLength', v, b.literal('utf8')))
        }
        // Fallback for non-node: genericUtf8Length is a runtime function.
        // We can't call it easily from JIT unless we expose it or inline logic.
        // Or we use TextEncoder (slow).
        // Since size() is mostly used for measurement before alloc, exactness matters.
        // If we are in JIT mode but target is web, we probably want to use TextEncoder or a helper.
        // But `size` in JIT is used for fixed size calculation mostly?
        // Wait, `measure` in `compile.ts` calls `runtime.size` if not fixed size.
        // `jit.size` seems to be used mainly if `jit` is called.
        // `src/types.ts`: `size: (c: C, val: T) => S`.
        
        // Actually, `src/compile.ts` uses `rootCodec.jit(opts).size`? 
        // No, `compile.ts`: `const measure = isFixedSize(rootCodec) ? () => rootCodec.size : (val: T) => runtime.size(DUMMY_CURSOR, val)`
        // So JIT `size` function is NOT used by `compile.ts` for dynamic sizing.
        // It might be used inside composite codecs.
        
        // Let's assume we can return a dummy 0 or something if not critical?
        // But if a struct calls `field.jit.size()`, it expects a Ref<number>.
        
        // Replicating genericUtf8Length logic in JIT is tedious.
        // We can use `TextEncoder` if available.
        const enc = c.use('encoder')
        const encoded = b.callMethod(enc, 'encode', v)
        return b.add(4, b.prop(encoded, 'length'))
    },
  }),
})
