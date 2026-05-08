import { it, expect, describe } from 'vitest'

import { varintLength } from '../src/codec/primitive/uint.js'
import * as t from '../src/index.js'

describe('VarInt', () => {
  const modes = [
    { name: 'runtime', mode: 'runtime' as const },
    { name: 'jit', mode: 'jit' as const },
  ]

  for (const { name, mode } of modes) {
    describe(name, () => {
      it('should encode and decode varints', () => {
        const schema = t.uint()
        const model = t.compile(schema, { mode })

        const values = [0, 1, 127, 128, 255, 300, 16383, 16384, 1000000, Number.MAX_SAFE_INTEGER]

        for (const v of values) {
          const encoded = model.encode(v)
          expect(model.decode(encoded)).toBe(v)
        }
      })

      it('should respect varint option in list', () => {
        const schema = t.list(t.u8(), { length: t.uint() })
        const model = t.compile(schema, { mode })

        const value = [1, 2, 3]
        const encoded = model.encode(value)

        // 1 byte for length (3 < 128) + 3 bytes for items
        expect(encoded.length).toBe(4)
        expect(encoded[0]).toBe(3) // Length 3

        expect(model.decode(encoded)).toEqual(value)
      })

      it('measure matches encoded length for values requiring 6/7/8 byte varint', () => {
        const schema = t.uint()
        const model = t.compile(schema, { mode })
        for (const v of [2 ** 35, 2 ** 42, 2 ** 49, Number.MAX_SAFE_INTEGER]) {
          expect(model.measure(v)).toBe(model.encode(v).length)
          expect(model.decode(model.encode(v))).toBe(v)
        }
      })

      it('should handle large list with varint length', () => {
        const schema = t.list(t.u8(), { length: t.uint() })
        const model = t.compile(schema, { mode })

        // 130 items (needs 2 bytes for length varint: 130 = 2 + 128)
        // 130 = 0x82, 00...
        // 130 in binary: 10000010
        // Group 1: 0000010 (2) | 0x80 = 0x82 (130)
        // Group 2: 1 (1)
        // So varint is 0x82 0x01

        const value = new Array(130).fill(1)
        const encoded = model.encode(value)

        expect(encoded.length).toBe(130 + 2)
        expect(encoded[0]).toBe(0x82)
        expect(encoded[1]).toBe(0x01)

        expect(model.decode(encoded)).toEqual(value)
      })
    })
  }

  it('varintLength matches actual encoder output', () => {
    const actual = (v: number) => {
      let n = 0
      while (v > 127) {
        n++
        v = Math.floor(v / 128)
      }
      return n + 1
    }
    for (const v of [
      0,
      127,
      128,
      16383,
      16384,
      2 ** 21 - 1,
      2 ** 21,
      2 ** 28 - 1,
      2 ** 28,
      2 ** 35 - 1,
      2 ** 35,
      2 ** 42 - 1,
      2 ** 42,
      2 ** 49 - 1,
      2 ** 49,
      Number.MAX_SAFE_INTEGER,
    ]) {
      expect(varintLength(v)).toBe(actual(v))
    }
  })
})
