import { describe, test, expect } from 'vitest'
import { BinError } from '../src/error.js'
import * as b from '../src/index.js'

describe('Error Context Tracking', () => {
  const User = b.struct({
    id: b.u32(),
    profile: b.struct({ name: b.str(), tags: b.array(b.str()) }),
  })

  const model = b.compile(User, { debug: true, mode: b.runtime })

  test('reports context path on write failure', () => {
    const StrictStruct = b.struct({ a: b.struct({ b: b.array(b.u8()) }) })
    const strictModel = b.compile(StrictStruct, { debug: true, strictRange: true, mode: b.runtime })

    try {
      strictModel.encode({ a: { b: [10, 300] } })
      throw new Error('Should have failed')
    } catch (e) {
      expect(e).toBeInstanceOf(BinError)
      if (e instanceof BinError) {
        expect(e.path).toEqual(['a', 'b', 1])
        expect(e.message).toContain('(in .a.b[1])')
      }
    }
  })

  test('reports context path on read failure', () => {
    const data = { id: 1, profile: { name: 'Alice', tags: ['a', 'b'] } }
    const encoded = model.encode(data)
    const truncated = encoded.slice(0, encoded.length - 2)

    try {
      model.decode(truncated)
      throw new Error('Should have failed')
    } catch (e) {
      expect(e).toBeInstanceOf(BinError)
      if (e instanceof BinError) {
        const pathStr = e.path.map((k) => (typeof k === 'number' ? `[${k}]` : `.${k}`)).join('')
        expect(pathStr).toBe('.profile.tags[1]')
      }
    }
  })

  test('reports correct path for list overflow', () => {
    const ListStruct = b.struct({ items: b.array(b.u8()) })
    const listModel = b.compile(ListStruct, { debug: true, mode: b.runtime, maxListLength: 2 })
    const buf = new Uint8Array(4 + 4 + 5)
    new DataView(buf.buffer).setUint32(0, 5, false)

    try {
      listModel.decode(buf)
    } catch (e) {
      expect(e).toBeInstanceOf(BinError)
      if (e instanceof BinError) expect(e.path).toEqual(['items'])
    }
  })
})
