import { describe, it, expect } from 'vitest'
import * as b from '../src/index.js'

describe('layout', () => {
  it('struct: root carries shape + children with per-field slots', () => {
    const c = b.struct({ a: b.u8(), n: b.utf8() })
    const root = b.layout(c, b.encode(c, { a: 7, n: 'hi' }))
    expect(root.type).toBe('struct')
    expect(root.offset).toBe(0)
    expect(root.size).toBe(4)
    expect(root.value).toEqual({ a: 7, n: 'hi' })
    expect(root.children?.map((k) => [k.path, k.offset, k.size, k.value, k.type])).toEqual([
      [['a'], 0, 1, 7, 'u8'],
      [['n'], 1, 3, 'hi', 'lpUtf8'],
    ])
  })

  it('list: prepends a `length` child before per-item slots', () => {
    const c = b.list(b.u16())
    const root = b.layout(c, b.encode(c, [10, 20, 30]))
    expect(root.type).toBe('list')
    const kids = root.children!
    expect(kids[0]).toMatchObject({ path: ['length'], value: 3, type: 'varint' })
    expect(kids.slice(1).map((k) => [k.path, k.value])).toEqual([
      [[0], 10],
      [[1], 20],
      [[2], 30],
    ])
  })

  it('array: emits one slot per element, no length prefix', () => {
    const c = b.array(b.u8(), 3)
    const root = b.layout(c, b.encode(c, [1, 2, 3]))
    expect(root.type).toBe('array')
    expect(root.children!.map((k) => [k.path, k.value])).toEqual([
      [[0], 1],
      [[1], 2],
      [[2], 3],
    ])
  })

  it('set: walks items until r.end (consumes the framed window)', () => {
    const c = b.framed(b.set(b.u8()))
    const root = b.layout(c, b.encode(c, new Set([1, 2, 3])))
    const inner = root.children!.find((k) => k.type === 'set')!
    expect(inner.children!.map((k) => [k.path, k.value])).toEqual([
      [[0], 1],
      [[1], 2],
      [[2], 3],
    ])
  })

  it('map: pairs each k/v with [i, "key"] / [i, "value"] paths', () => {
    const c = b.framed(b.map(b.u8(), b.u8()), { length: b.u8() })
    const root = b.layout(
      c,
      b.encode(
        c,
        new Map([
          [1, 10],
          [2, 20],
        ]),
      ),
    )
    const inner = root.children!.find((k) => k.type === 'map')!
    expect(inner.children!.map((k) => [k.path, k.value])).toEqual([
      [[0, 'key'], 1],
      [[0, 'value'], 10],
      [[1, 'key'], 2],
      [[1, 'value'], 20],
    ])
  })

  it('framed: emits an <unused> slot when inner under-consumes the frame', () => {
    const c = b.framed(b.u8(), { length: b.u8() })
    // hand-crafted: 3-byte frame containing a single u8, then 2 unused bytes.
    const root = b.layout(c, new Uint8Array([3, 7, 0, 0]))
    const tail = root.children![root.children!.length - 1]!
    expect(tail).toMatchObject({ path: ['<unused>'], offset: 2, size: 2, type: 'unused' })
    expect(tail.value).toBeUndefined()
  })

  it('padded: emits a <padding> slot for the trailing zero-fill', () => {
    const c = b.padded(b.u8(), 4)
    const root = b.layout(c, b.encode(c, 7))
    expect(root.children).toHaveLength(2)
    expect(root.children![1]).toMatchObject({ path: ['<padding>'], offset: 1, size: 3, type: 'padding' })
  })

  it('union-keyed (sized): tag slot + active variant slot', () => {
    const c = b.union.fixed({ a: b.u8(), bb: b.u32() })
    const root = b.layout(c, b.encode(c, { bb: 0xdeadbeef }))
    expect(root.type).toBe('union-keyed')
    expect(root.children!.map((k) => [k.path, k.value, k.type])).toEqual([
      [['tag'], 1, 'u8'],
      [['bb'], 0xdeadbeef, 'u32Be'],
    ])
  })

  it('union-tagged (literal): emits a separate tag-index slot then the variant struct', () => {
    const c = b.union('k', [
      b.struct({ k: b.literal('a' as const), v: b.u8() }),
      b.struct({ k: b.literal('b' as const), v: b.u32() }),
    ])
    const root = b.layout(c, b.encode(c, { k: 'b', v: 0xdeadbeef }))
    expect(root.type).toBe('union-tagged')
    expect(root.children![0]).toMatchObject({ path: ['tag'], value: 1, type: 'u8' })
    expect(root.children![1]).toMatchObject({ path: ['b'], type: 'struct' })
  })

  it('union-tagged (constant): peeks the tag, no separate index slot', () => {
    const c = b.union('k', [
      b.struct({ k: b.constant(b.u8(), 0x10), v: b.u8() }),
      b.struct({ k: b.constant(b.u8(), 0x20), v: b.u32() }),
    ])
    const root = b.layout(c, b.encode(c, { k: 0x20, v: 0xdeadbeef }))
    expect(root.type).toBe('union-tagged')
    expect(root.children).toHaveLength(1)
    expect(root.children![0]).toMatchObject({ path: [0x20], type: 'struct' })
  })

  it('lazy: transparent — root is the inner codec, no `lazy` node emitted', () => {
    const c = b.lazy(() => b.struct({ x: b.u8() }))
    const root = b.layout(c, b.encode(c, { x: 7 }))
    expect(root.type).toBe('struct')
    expect(root.children!.map((k) => [k.path, k.value])).toEqual([[['x'], 7]])
  })

  it('leaf scalar at root: no children, value populated', () => {
    const root = b.layout(b.varint(), b.encode(b.varint(), 150))
    expect(root).toMatchObject({ path: [], offset: 0, size: 2, value: 150, type: 'varint' })
    expect(root.children).toBeUndefined()
  })
})

describe('slots', () => {
  it('flattens composites to leaf rows, preserving offset+size+path+value+type', () => {
    const c = b.struct({ a: b.u8(), xs: b.list(b.u16()) })
    const out = b.slots(c, b.encode(c, { a: 7, xs: [10, 20] }))
    expect(out).toEqual([
      { path: ['a'], offset: 0, size: 1, value: 7, type: 'u8' },
      { path: ['xs', 'length'], offset: 1, size: 1, value: 2, type: 'varint' },
      { path: ['xs', 0], offset: 2, size: 2, value: 10, type: 'u16Be' },
      { path: ['xs', 1], offset: 4, size: 2, value: 20, type: 'u16Be' },
    ])
  })

  it('offsets are monotonically non-decreasing and cover the whole buffer', () => {
    const c = b.struct({ a: b.u8(), n: b.utf8(), xs: b.list(b.u8()) })
    const buf = b.encode(c, { a: 1, n: 'hello', xs: [9, 8, 7] })
    const out = b.slots(c, buf)
    for (let i = 1; i < out.length; i++) expect(out[i]!.offset).toBeGreaterThanOrEqual(out[i - 1]!.offset)
    const last = out[out.length - 1]!
    expect(last.offset + last.size).toBe(buf.length)
  })
})

describe('describe', () => {
  it('struct: header + child tree with size labels', () => {
    const out = b.describe(b.struct({ a: b.u8(), n: b.utf8() }))
    expect(out).toBe(['struct (dynamic)', '├─ a: u8 (1 byte)', '└─ n: lpUtf8 (dynamic)'].join('\n'))
  })

  it('varint: special-case "1–5 bytes" label', () => {
    expect(b.describe(b.varint())).toBe('varint (1–5 bytes)')
  })

  it('list: shows length + items × N children', () => {
    const out = b.describe(b.list(b.u16()))
    expect(out).toContain('list (dynamic)')
    expect(out).toContain('├─ length: varint (1–5 bytes)')
    expect(out).toContain('└─ items × N: u16Be (2 bytes)')
  })

  it('union-tagged: includes one entry per variant', () => {
    const c = b.union('k', [
      b.struct({ k: b.literal('a' as const), v: b.u8() }),
      b.struct({ k: b.literal('b' as const), v: b.u32() }),
    ])
    const out = b.describe(c)
    expect(out).toContain('union-tagged')
    expect(out).toContain('variant "a"')
    expect(out).toContain('variant "b"')
  })
})

describe('annotate', () => {
  it('renders a header row + per-slot rows + trailing summary', () => {
    const c = b.struct({ a: b.u8(), n: b.utf8() })
    const out = b.annotate(c, b.encode(c, { a: 7, n: 'hi' }))
    const [header, ...rest] = out.split('\n')
    expect(header).toMatch(/offset\s+size\s+hex\s+path\s+type\s+value/)
    expect(rest.join('\n')).toMatch(/0x0000\s+1\s+07\s+a\s+u8\s+7/)
    expect(rest.join('\n')).toMatch(/0x0001\s+3\s+02 68 69\s+n\s+lpUtf8\s+"hi"/)
    expect(out).toMatch(/\n\n2 regions, 4\/4 bytes$/)
  })

  it('singularises the trailer ("1 region, 1/1 byte")', () => {
    const out = b.annotate(b.u8(), new Uint8Array([7]))
    expect(out).toMatch(/\n\n1 region, 1\/1 byte$/)
  })

  it('reports unconsumed bytes when the buffer outlives the codec', () => {
    const out = b.annotate(b.u8(), new Uint8Array([7, 99, 99]))
    expect(out).toMatch(/\n\n1 region, 1\/3 bytes \(2 unconsumed\)$/)
  })

  it('uses · for the empty-path row of a leaf codec', () => {
    const out = b.annotate(b.u8(), new Uint8Array([7]))
    expect(out).toMatch(/0x0000\s+1\s+07\s+·\s+u8\s+7/)
  })
})

describe('inspect', () => {
  it('equals annotate(codec, encode(codec, value)) for the same input', () => {
    const c = b.struct({ a: b.u8(), n: b.utf8() })
    const v = { a: 7, n: 'hi' }
    expect(b.inspect(c, v)).toBe(b.annotate(c, b.encode(c, v)))
  })
})

describe('error tolerance', () => {
  it('sized leaf in struct: recover and continue with siblings', () => {
    const c = b.struct({ a: b.u32(), b: b.u8() })
    const out = b.slots(c, new Uint8Array(2))
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ path: ['a'], offset: 0, size: 4, type: 'error' })
    expect(out[1]).toMatchObject({ path: ['b'], offset: 4, size: 1, type: 'error' })
    expect(out[0]!.value).toContain('bounds')
  })

  it('dynamic leaf failure bails: siblings not walked', () => {
    const c = b.struct({ a: b.utf8(), b: b.u8() })
    const out = b.slots(c, new Uint8Array([0x80]))
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ path: ['a'], offset: 0, type: 'error', value: 'Expected 2 bytes, got 1' })
  })

  it('array element recovery: first element decoded, rest emitted as errors', () => {
    const c = b.array(b.u32(), 3)
    const out = b.slots(c, new Uint8Array(5))
    expect(out[0]).toMatchObject({ path: [0], value: 0, type: 'u32Be' })
    expect(out[1]).toMatchObject({ path: [1], offset: 4, size: 4, type: 'error' })
    expect(out[2]).toMatchObject({ path: [2], offset: 8, size: 4, type: 'error' })
  })

  it('list with dynamic item: first item decoded, second bails', () => {
    // len=2, then utf8('hi') = [2, 0x68, 0x69], then truncated 0x80 (continuation, no next byte)
    const c = b.list(b.utf8())
    const out = b.slots(c, new Uint8Array([2, 2, 0x68, 0x69, 0x80]))
    expect(out.map((s) => [s.path, s.type, s.value])).toEqual([
      [['length'], 'varint', 2],
      [[0], 'lpUtf8', 'hi'],
      [[1], 'error', 'Expected 6 bytes, got 5'],
    ])
  })

  it('union-keyed: out-of-range tag emits a single error slot (no duplicate u8 row)', () => {
    const c = b.union.fixed({ a: b.u8(), bb: b.u8() })
    const out = b.slots(c, new Uint8Array([9, 0]))
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ path: ['tag'], offset: 0, size: 1, type: 'error' })
    expect(out[0]!.value).toMatch(/out of bounds/)
  })

  it('annotate trailer appears on dynamic bail', () => {
    const c = b.struct({ a: b.utf8(), b: b.u8() })
    const txt = b.annotate(c, new Uint8Array([0x80]))
    expect(txt).toMatch(/\n\nFAILED at a \(offset 0\): Expected 2 bytes, got 1$/)
  })

  it('annotate has no FAILED trailer when only sized recovery happened', () => {
    const c = b.struct({ a: b.u32(), b: b.u8() })
    const txt = b.annotate(c, new Uint8Array(2))
    expect(txt).not.toMatch(/FAILED at/)
  })

  it('inspect on valid input is unaffected', () => {
    const c = b.struct({ a: b.u8(), n: b.utf8() })
    const txt = b.inspect(c, { a: 7, n: 'hi' })
    expect(txt).not.toMatch(/error/)
    expect(txt).not.toMatch(/FAILED at/)
  })
})
