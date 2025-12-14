import { it, expect, describe } from 'vitest'
import { runtime } from '../src/runtime/index.js'
import { jitt } from '../src/jitt/index.js'
import { t } from '../src/index.js'

describe('Options', () => {
  const modes = [
    { name: 'runtime', family: runtime },
    { name: 'jit', family: jitt },
  ]

  for (const { name, family } of modes) {
    describe(name, () => {
      it('should respect maxStringLength', () => {
        const schema = t.str()
        // Default (10GB)
        const model = t.compile(schema, { mode: family })
        const val = 'hello'
        const buf = model.encode(val)
        expect(model.decode(buf)).toBe(val)

        // Strict limit
        const limitModel = t.compile(schema, { mode: family, maxStringLength: 3 })
        expect(() => limitModel.decode(buf)).toThrow(/exceeds max 3/)
      })

      it('should respect strictRange for u8', () => {
        const schema = t.u8()
        // Default (false) - wrap
        const model = t.compile(schema, { mode: family })
        const buf = new Uint8Array(1)
        model.encode(300, buf)
        expect(buf[0]).toBe(44) // 300 % 256 = 44

        // Strict (true) - throw
        const strictModel = t.compile(schema, { mode: family, strictRange: true })
        expect(() => strictModel.encode(300, buf)).toThrow(/out of range/)
      })

      it('should respect strictRange for i8', () => {
        const schema = t.i8()
        const buf = new Uint8Array(1)

        // Strict (true) - throw
        const strictModel = t.compile(schema, { mode: family, strictRange: true })
        expect(() => strictModel.encode(128, buf)).toThrow(/out of range/)
        expect(() => strictModel.encode(-129, buf)).toThrow(/out of range/)

        strictModel.encode(127, buf) // ok
        strictModel.encode(-128, buf) // ok
      })
    })
  }
})
