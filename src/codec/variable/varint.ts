import { CompileOptions, Cursor, Codec } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'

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
    write: ({ c, b }, v) => {
      if (opts.strictRange) {
        b.if(b.lt(v, 0), () => {
            b.throw('VarInt must be non-negative')
        })
      }
      
      const val = b.let('val', v)
      
      b.while(() => b.gt(val, 127), () => {
        // c.buf[c.pos] = (val & 127) | 128
        b.assign(b.at(c.buf, c.pos), b.or(b.and(val, 127), 128))
        c.increment(1)
        // val = Math.floor(val / 128)
        b.assign(val, b.callMethod(b.global('Math'), 'floor', b.div(val, 128)))
      })
      
      // c.buf[c.pos] = val
      b.assign(b.at(c.buf, c.pos), val)
      c.increment(1)
    },
    read: ({ c, b }) => {
      const v = b.let('v', 0)
      const shift = b.let('shift', 0)
      
      b.while(() => true, () => {
        const byte = b.def('byte', b.at(c.buf, c.pos))
        c.increment(1)
        
        // v += (byte & 0x7f) * (2 ** shift)
        // We use Math.pow(2, shift) or 1 << shift? 
        // 1 << shift is int32. Varints can be larger (53 bits safe integer).
        // 2 ** shift is safer.
        const multiplier = b.callMethod(b.global('Math'), 'pow', 2, shift)
        const part = b.mul(b.and(byte, 0x7f), multiplier)
        b.assign(v, b.add(v, part))
        
        // if ((byte & 0x80) === 0) break
        b.if(b.eq(b.and(byte, 0x80), 0), () => {
            b.break()
        })
        
        b.assign(shift, b.add(shift, 7))
      })
      
      return v
    },
    size: ({ b }, v) => {
        /*
          if (v < 128) return 1
          if (v < 16384) return 2
          ...
        */
        // Since `size` returns `Ref<number>`, we need an expression.
        // Nested ternaries.
        
        return b.ternary(b.lt(v, 128), 1,
          b.ternary(b.lt(v, 16384), 2,
            b.ternary(b.lt(v, 2097152), 3,
              b.ternary(b.lt(v, 268435456), 4, 
                b.literal(5) // Simplify for now or go full length
              )
            )
          )
        )
    },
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
