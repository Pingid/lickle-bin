import { describe, it, expect } from 'vitest'
import * as b from '../src/index.js'

describe('lens: reserved-name disambiguation', () => {
  it('struct fields named like lens accessors do not collide', () => {
    const c = b.struct({
      read: b.u8(),
      write: b.u8(),
      slice: b.u8(),
      size: b.u8(),
      offset: b.u8(),
      codec: b.u8(),
    })
    const L = b.lens(c)
    const buf = b.encode(c, { read: 1, write: 2, slice: 3, size: 4, offset: 5, codec: 6 })
    expect(L.read.$read(buf)).toBe(1)
    expect(L.write.$read(buf)).toBe(2)
    expect(L.slice.$read(buf)).toBe(3)
    expect(L.size.$read(buf)).toBe(4)
    expect(L.offset.$read(buf)).toBe(5)
    expect(L.codec.$read(buf)).toBe(6)
    L.read.$write(buf, 99)
    expect(b.decode(c, buf).read).toBe(99)
  })
})

// describe('lens: imap', () => {
//   it('does not drill into the underlying struct shape after imap', () => {
//     // imap transforms struct → number; lens must not expose `.a` from the inner struct.
//     const c = b.imap(
//       b.struct({ a: b.u8() }),
//       ({ a }) => a,
//       (a) => ({ a }),
//     )
//     const L = b.lens(c) as any
//     expect(L.a).toBeUndefined()
//     const buf = b.encode(c, 7)
//     expect(L.$read(buf)).toBe(7)
//   })
// })

describe('lens: scalar leaf', () => {
  const L = b.lens(b.u16())
  it('reads / writes / exposes offset+size', () => {
    expect(L.$offset).toBe(0)
    expect(L.$size).toBe(2)
    const buf = b.encode(b.u16(), 0x1234)
    expect(L.$read(buf)).toBe(0x1234)
    L.$write(buf, 0xbeef)
    expect(L.$read(buf)).toBe(0xbeef)
  })
})

describe('lens: struct', () => {
  const c = b.struct({ a: b.u8(), b: b.u16(), c: b.i32() })
  const L = b.lens(c)

  it('precomputes offsets / sizes', () => {
    expect(L.a.$offset).toBe(0)
    expect(L.a.$size).toBe(1)
    expect(L.b.$offset).toBe(1)
    expect(L.b.$size).toBe(2)
    expect(L.c.$offset).toBe(3)
    expect(L.c.$size).toBe(4)
    expect(L.$size).toBe(7)
  })

  it('reads scalar fields', () => {
    const buf = b.encode(c, { a: 1, b: 0x1234, c: -42 })
    expect(L.a.$read(buf)).toBe(1)
    expect(L.b.$read(buf)).toBe(0x1234)
    expect(L.c.$read(buf)).toBe(-42)
  })

  it('writes scalar fields', () => {
    const buf = b.encode(c, { a: 1, b: 0x1234, c: -42 })
    L.a.$write(buf, 9)
    L.b.$write(buf, 0xbeef)
    L.c.$write(buf, 7)
    expect(b.decode(c, buf)).toEqual({ a: 9, b: 0xbeef, c: 7 })
  })

  it('whole-struct read and write', () => {
    const buf = b.encode(c, { a: 1, b: 2, c: 3 })
    expect(L.$read(buf)).toEqual({ a: 1, b: 2, c: 3 })
    L.$write(buf, { a: 9, b: 8, c: -7 })
    expect(b.decode(c, buf)).toEqual({ a: 9, b: 8, c: -7 })
  })

  it('honours base offset', () => {
    const buf = new Uint8Array(c.s + 4)
    b.encode(c, { a: 1, b: 0x1234, c: -42 }, buf, 4)
    expect(L.a.$read(buf, 4)).toBe(1)
    expect(L.b.$read(buf, 4)).toBe(0x1234)
  })
})

describe('lens: nested structs', () => {
  const c = b.struct({
    head: b.struct({ a: b.u8(), b: b.u8() }),
    tail: b.struct({ x: b.u16(), y: b.u16() }),
  })
  const L = b.lens(c)

  it('drills into nested fields', () => {
    const buf = b.encode(c, { head: { a: 1, b: 2 }, tail: { x: 100, y: 200 } })
    expect(L.head.a.$read(buf)).toBe(1)
    expect(L.head.b.$read(buf)).toBe(2)
    expect(L.tail.y.$read(buf)).toBe(200)
  })

  it('writes via nested leaf setter', () => {
    const buf = b.encode(c, { head: { a: 1, b: 2 }, tail: { x: 100, y: 200 } })
    L.head.a.$write(buf, 9)
    L.tail.x.$write(buf, 0xabcd)
    expect(b.decode(c, buf)).toEqual({ head: { a: 9, b: 2 }, tail: { x: 0xabcd, y: 200 } })
  })

  it('reads/writes nested struct as a whole', () => {
    const buf = b.encode(c, { head: { a: 1, b: 2 }, tail: { x: 100, y: 200 } })
    expect(L.head.$read(buf)).toEqual({ a: 1, b: 2 })
    L.tail.$write(buf, { x: 1, y: 2 })
    expect(b.decode(c, buf)).toEqual({ head: { a: 1, b: 2 }, tail: { x: 1, y: 2 } })
  })
})

describe('lens: tuple', () => {
  const c = b.tuple(b.u8(), b.u16(), b.i32())
  const L = b.lens(c)

  it('exposes indexed lenses + length', () => {
    expect(L.length).toBe(3)
    expect(L[0]!.$offset).toBe(0)
    expect(L[1]!.$offset).toBe(1)
    expect(L[2]!.$offset).toBe(3)
  })

  it('reads / writes by index', () => {
    const buf = b.encode(c, [1, 2, 3])
    expect(L[0]!.$read(buf)).toBe(1)
    expect(L[1]!.$read(buf)).toBe(2)
    expect(L[2]!.$read(buf)).toBe(3)
    L[1]!.$write(buf, 0x4242)
    expect(b.decode(c, buf)).toEqual([1, 0x4242, 3])
  })
})

describe('lens: array (fixed)', () => {
  const c = b.array(b.u16(), 4)
  const L = b.lens(c)

  it('exposes per-index lenses with precomputed offsets', () => {
    expect(L.length).toBe(4)
    expect(L.at(0).$offset).toBe(0)
    expect(L.at(2).$offset).toBe(4)
  })

  it('reads / writes by index', () => {
    const buf = b.encode(c, [10, 20, 30, 40])
    expect(L.at(0).$read(buf)).toBe(10)
    expect(L.at(3).$read(buf)).toBe(40)
    L.at(2).$write(buf, 999)
    expect(b.decode(c, buf)).toEqual([10, 20, 999, 40])
  })

  it('throws on out-of-bounds index', () => {
    expect(() => L.at(-1)).toThrow(RangeError)
    expect(() => L.at(4)).toThrow(RangeError)
  })
})

describe('lens: array of structs', () => {
  const item = b.struct({ x: b.u8(), y: b.u8() })
  const c = b.array(item, 3)
  const L = b.lens(c)

  it('drills into struct via at(i).<field>', () => {
    const buf = b.encode(c, [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ])
    expect(L.at(1).x.$read(buf)).toBe(3)
    expect(L.at(2).y.$read(buf)).toBe(6)
    L.at(1).x.$write(buf, 99)
    expect(b.decode(c, buf)).toEqual([
      { x: 1, y: 2 },
      { x: 99, y: 4 },
      { x: 5, y: 6 },
    ])
  })
})

describe('lens: list of sized', () => {
  const c = b.list(b.u16())
  const L = b.lens(c)

  it('whole-list read/write', () => {
    const buf = b.encode(c, [10, 20, 30])
    expect(L.$read(buf)).toEqual([10, 20, 30])
    L.$write(buf, [1, 2, 3])
    expect(b.decode(c, buf)).toEqual([1, 2, 3])
  })

  it('rejects whole-list write of different length', () => {
    const buf = b.encode(c, [1, 2, 3])
    expect(() => L.$write(buf, [1, 2])).toThrow(RangeError)
    expect(() => L.$write(buf, [1, 2, 3, 4])).toThrow(RangeError)
  })

  it('bind() returns a per-buffer handle for repeat access', () => {
    const buf = b.encode(c, [10, 20, 30, 40, 50])
    const bound = L.bind(buf)
    expect(bound.length).toBe(5)
    expect(bound.at(0)).toBe(10)
    expect(bound.at(4)).toBe(50)
    bound.set(2, 999)
    expect(b.decode(c, buf)).toEqual([10, 20, 999, 40, 50])
  })

  it('forEach + toArray', () => {
    const buf = b.encode(c, [1, 2, 3])
    const bound = L.bind(buf)
    const seen: number[] = []
    bound.forEach((v, i) => seen.push(v + i))
    expect(seen).toEqual([1, 3, 5])
    expect(bound.toArray()).toEqual([1, 2, 3])
  })

  it('out-of-bounds at()/set() throws', () => {
    const buf = b.encode(c, [1, 2, 3])
    const bound = L.bind(buf)
    expect(() => bound.at(3)).toThrow(RangeError)
    expect(() => bound.set(-1, 0)).toThrow(RangeError)
  })
})

describe('lens: list of structs', () => {
  const item = b.struct({ k: b.u8(), v: b.u16() })
  const c = b.list(item)
  const L = b.lens(c)

  it('bound.at returns decoded struct', () => {
    const buf = b.encode(c, [
      { k: 1, v: 10 },
      { k: 2, v: 20 },
    ])
    const bound = L.bind(buf)
    expect(bound.at(0)).toEqual({ k: 1, v: 10 })
    expect(bound.at(1)).toEqual({ k: 2, v: 20 })
  })

  it('bound.set writes whole struct at index', () => {
    const buf = b.encode(c, [
      { k: 1, v: 10 },
      { k: 2, v: 20 },
    ])
    L.bind(buf).set(1, { k: 9, v: 99 })
    expect(b.decode(c, buf)).toEqual([
      { k: 1, v: 10 },
      { k: 9, v: 99 },
    ])
  })
})

describe('lens: dynamic-position fields', () => {
  // Struct with utf8 in the middle — `age` and `score` live at offsets that
  // depend on the encoded length of `name`.
  const c = b.struct({ name: b.utf8(), age: b.u8(), score: b.u32() })
  const L = b.lens(c)

  it('reads each field correctly', () => {
    const buf = b.encode(c, { name: 'alice', age: 30, score: 1000 })
    expect(L.name.$read(buf)).toBe('alice')
    expect(L.age.$read(buf)).toBe(30)
    expect(L.score.$read(buf)).toBe(1000)
  })

  it('does not expose `offset` for dynamic-position fields', () => {
    expect(L.name.$offset).toBe(0)
    expect(L.age.$offset).toBeUndefined()
    expect(L.score.$offset).toBeUndefined()
  })

  it('writes a sized field at a dynamic position', () => {
    const buf = b.encode(c, { name: 'alice', age: 30, score: 1000 })
    L.age.$write(buf, 99)
    L.score.$write(buf, 0xdeadbeef)
    expect(b.decode(c, buf)).toEqual({ name: 'alice', age: 99, score: 0xdeadbeef })
  })

  it('accepts unsized write of identical encoded length', () => {
    const buf = b.encode(c, { name: 'alice', age: 30, score: 1000 })
    L.name.$write(buf, 'becca') // also 5 bytes UTF-8
    expect(b.decode(c, buf)).toEqual({ name: 'becca', age: 30, score: 1000 })
  })

  it('rejects unsized write with different encoded length', () => {
    const buf = b.encode(c, { name: 'alice', age: 30, score: 1000 })
    expect(() => L.name.$write(buf, 'bob')).toThrow(RangeError)
    expect(() => L.name.$write(buf, 'alexandra')).toThrow(RangeError)
    // and the buffer is unchanged
    expect(L.name.$read(buf)).toBe('alice')
    expect(L.age.$read(buf)).toBe(30)
    expect(L.score.$read(buf)).toBe(1000)
  })
})

describe('lens: list of unsized item', () => {
  const c = b.list(b.utf8())
  const L = b.lens(c)

  it('bound iterates and reads via cached offsets', () => {
    const buf = b.encode(c, ['hi', 'world', 'foo'])
    const bound = L.bind(buf)
    expect(bound.length).toBe(3)
    expect(bound.at(0)).toBe('hi')
    expect(bound.at(2)).toBe('foo')
    expect([...bound]).toEqual(['hi', 'world', 'foo'])
    expect(bound.toArray()).toEqual(['hi', 'world', 'foo'])
  })

  it('rejects per-index set with different encoded length', () => {
    const buf = b.encode(c, ['hi', 'world', 'foo'])
    const bound = L.bind(buf)
    expect(() => bound.set(1, 'morelongstring')).toThrow(RangeError)
  })
})

describe('lens: slice() returns zero-copy view', () => {
  it('sized leaf returns subarray of correct length', () => {
    const c = b.struct({ a: b.u8(), b: b.u32(), c: b.u8() })
    const L = b.lens(c)
    const buf = b.encode(c, { a: 1, b: 0x01020304, c: 9 })
    const slice = L.b.$slice(buf)
    expect(slice).toBeInstanceOf(Uint8Array)
    expect(slice.length).toBe(4)
    expect(slice.buffer).toBe(buf.buffer) // zero-copy
  })

  it('unsized leaf returns subarray covering encoded form', () => {
    const c = b.struct({ id: b.u8(), name: b.utf8() })
    const L = b.lens(c)
    const buf = b.encode(c, { id: 7, name: 'hello' })
    const slice = L.name.$slice(buf)
    // 1 byte varint length + 5 bytes 'hello' = 6 bytes
    expect(slice.length).toBe(6)
    expect(slice[0]).toBe(5) // varint length
  })
})

describe('lens: Symbol.iterator on bound', () => {
  it('list spread / for-of', () => {
    const c = b.list(b.u16())
    const L = b.lens(c)
    const buf = b.encode(c, [10, 20, 30])
    const bound = L.bind(buf)
    expect([...bound]).toEqual([10, 20, 30])
    let sum = 0
    for (const x of bound) sum += x
    expect(sum).toBe(60)
  })
})

describe('lens: bind() — bound lens tree', () => {
  it('scalar leaf: bound $read/$write/$slice take no buffer', () => {
    const L = b.lens(b.u16())
    const buf = b.encode(b.u16(), 0x1234)
    const bound = L.bind(buf)
    expect(bound.$offset).toBe(0)
    expect(bound.$size).toBe(2)
    expect(bound.$read()).toBe(0x1234)
    bound.$write(0xbeef)
    expect(bound.$read()).toBe(0xbeef)
    expect(bound.$slice()).toEqual(new Uint8Array([0xbe, 0xef]))
  })

  it('struct: bound fields read/write at fixed offsets without passing buf', () => {
    const c = b.struct({ id: b.u32(), active: b.bool() })
    const L = b.lens(c)
    const buf = b.encode(c, { id: 1, active: true })
    const bound = L.bind(buf)
    expect(bound.id.$read()).toBe(1)
    expect(bound.active.$read()).toBe(true)
    bound.id.$write(99)
    bound.active.$write(false)
    expect(bound.$read()).toEqual({ id: 99, active: false })
  })

  it('struct: $offset on bound nodes is absolute (includes base)', () => {
    const c = b.struct({ a: b.u8(), b: b.u16() })
    const L = b.lens(c)
    const buf = new Uint8Array(c.s + 4)
    b.encode(c, { a: 1, b: 0x1234 }, buf, 4)
    const bound = L.bind(buf, 4)
    expect(bound.$offset).toBe(4)
    expect(bound.a.$offset).toBe(4)
    expect(bound.b.$offset).toBe(5)
    expect(bound.a.$read()).toBe(1)
    expect(bound.b.$read()).toBe(0x1234)
  })

  it('array of struct: bound.at(i).field.$write works', () => {
    const Pt = b.struct({ x: b.u8(), y: b.u8() })
    const c = b.array(Pt, 3)
    const L = b.lens(c)
    const buf = b.encode(c, [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ])
    const bound = L.bind(buf)
    expect(bound.length).toBe(3)
    expect(bound.at(1).x.$read()).toBe(3)
    bound.at(1).x.$write(42)
    expect(b.decode(c, buf)).toEqual([
      { x: 1, y: 2 },
      { x: 42, y: 4 },
      { x: 5, y: 6 },
    ])
  })

  it('tuple: bound indices read/write', () => {
    const c = b.tuple(b.u8(), b.u16(), b.i32())
    const L = b.lens(c)
    const buf = b.encode(c, [1, 2, 3])
    const bound = L.bind(buf)
    expect(bound.length).toBe(3)
    expect(bound[0]!.$read()).toBe(1)
    expect(bound[1]!.$read()).toBe(2)
    bound[1]!.$write(0x4242)
    expect(b.decode(c, buf)).toEqual([1, 0x4242, 3])
  })

  it('list: bind is a superset (BoundList + bound base accessors)', () => {
    const c = b.list(b.u16())
    const L = b.lens(c)
    const buf = b.encode(c, [10, 20, 30])
    const bound = L.bind(buf)
    expect(bound.length).toBe(3)
    expect(bound.at(0)).toBe(10)
    expect(bound.toArray()).toEqual([10, 20, 30])
    expect([...bound]).toEqual([10, 20, 30])
    expect(bound.$read()).toEqual([10, 20, 30])
    bound.set(1, 999)
    expect(bound.at(1)).toBe(999)
  })

  it('struct containing a list: nested bound list keeps iteration helpers', () => {
    const c = b.struct({ tag: b.u8(), items: b.list(b.u8()) })
    const L = b.lens(c)
    const buf = b.encode(c, { tag: 7, items: [10, 20, 30] })
    const bound = L.bind(buf)
    expect(bound.tag.$read()).toBe(7)
    expect(bound.items.length).toBe(3)
    expect(bound.items.toArray()).toEqual([10, 20, 30])
    expect(bound.items.at(1)).toBe(20)
  })

  it('bound $write throws on unsized resize, same as unbound', () => {
    const c = b.struct({ name: b.utf8(), age: b.u8() })
    const L = b.lens(c)
    const buf = b.encode(c, { name: 'alice', age: 30 })
    const bound = L.bind(buf)
    expect(() => bound.name.$write('bob')).toThrow(RangeError)
    bound.name.$write('becca')
    expect(bound.$read()).toEqual({ name: 'becca', age: 30 })
  })

  it('list $read after bind: cache is keyed by codec so length-prefix read does not poison list read', () => {
    // Regression: previously the cache was keyed by start offset only, so the
    // list's bind reading the varint length at offset 0 poisoned a later
    // $read of the list codec at offset 0.
    const c = b.list(b.u16())
    const L = b.lens(c)
    const buf = b.encode(c, [10, 20, 30])
    const bound = L.bind(buf)
    expect(bound.length).toBe(3)
    expect(bound.$read()).toEqual([10, 20, 30])
    expect(L.$read(buf)).toEqual([10, 20, 30])
  })
})

describe('lens: non-recursive lazy preserves inner codec typing', () => {
  // No annotation on `b.lazy` → its return type carries the inner struct codec,
  // so the lens drills with full structural typing (not just the LensBase leaf
  // fallback used by recursive Lazy<D, E>).
  const c = b.lazy(() => b.struct({ a: b.u8(), b: b.u16() }))
  const L = b.lens(c)

  it('drills into struct fields with precomputed offsets', () => {
    expect(L.a.$offset).toBe(0)
    expect(L.a.$size).toBe(1)
    expect(L.b.$offset).toBe(1)
    expect(L.b.$size).toBe(2)
  })

  it('reads / writes fields end-to-end', () => {
    const buf = b.encode(c, { a: 7, b: 0x1234 })
    expect(L.a.$read(buf)).toBe(7)
    expect(L.b.$read(buf)).toBe(0x1234)
    L.b.$write(buf, 0xbeef)
    expect(b.decode(c, buf)).toEqual({ a: 7, b: 0xbeef })
  })
})

describe('lens: lazy / recursive types', () => {
  type Tree = { value: number; children: Tree[] }
  const l: b.Lazy<Tree> = b.lazy(() => b.struct({ value: b.u32(), children: b.list(l) }))

  const sample: Tree = {
    value: 1,
    children: [
      { value: 2, children: [{ value: 4, children: [] }] },
      { value: 3, children: [] },
    ],
  }

  it('codec round-trips a recursive tree', () => {
    expect(b.decode(l, b.encode(l, sample))).toEqual(sample)
  })

  it('lens resolves through lazy and exposes struct fields', () => {
    const buf = b.encode(l, sample)
    const L = b.lens(l)

    expect(L.value.$read(buf)).toBe(1)
    expect(L.value.$size).toBe(4)
  })

  it('lens.children.bind(buf) iterates child subtrees', () => {
    const buf = b.encode(l, sample)
    const L = b.lens(l)
    const children = L.children.bind(buf)
    expect(children.length).toBe(2)
    expect(children.at(0)).toEqual(sample.children[0])
    expect(children.at(1)).toEqual(sample.children[1])
    expect(children.toArray()).toEqual(sample.children)
    expect([...children]).toEqual(sample.children)
  })

  it('writes to a sized field at the root work in place', () => {
    const buf = b.encode(l, sample)
    const L = b.lens(l)
    L.value.$write(buf, 99)
    expect(b.decode(l, buf).value).toBe(99)
    // children unaffected
    expect(b.decode(l, buf).children).toEqual(sample.children)
  })

  it('handles deeper recursion (3+ levels) without infinite build', () => {
    const deep: Tree = {
      value: 0,
      children: [{ value: 1, children: [{ value: 2, children: [{ value: 3, children: [] }] }] }],
    }
    const buf = b.encode(l, deep)
    const L = b.lens(l)
    expect(L.value.$read(buf)).toBe(0)
    const c0 = L.children.bind(buf).at(0)
    expect(c0).toEqual(deep.children[0])
  })
})

describe('lens: keyed.fixed', () => {
  const c = b.keyed.fixed({ a: b.u8(), b: b.u32(), c: b.array(b.u8(), 2) })
  const L = b.lens(c)

  it('exposes union $size = 1 + max(variant) and variants pinned at offset 1', () => {
    expect(L.$offset).toBe(0)
    expect(L.$size).toBe(1 + 4)
    expect(L.a.$offset).toBe(1)
    expect(L.a.$size).toBe(1)
    expect(L.b.$offset).toBe(1)
    expect(L.b.$size).toBe(4)
    expect(L.c.$offset).toBe(1)
    expect(L.c.$size).toBe(2)
  })

  it('$read returns the active variant; non-active variants read as undefined', () => {
    const buf = b.encode(c, { b: 0xdeadbeef })
    expect(L.a.$read(buf)).toBeUndefined()
    expect(L.b.$read(buf)).toBe(0xdeadbeef)
    expect(L.c.$read(buf)).toBeUndefined()
  })

  it('$write switches the tag and zero-pads to slot size', () => {
    const buf = b.encode(c, { a: 7 })
    L.b.$write(buf, 0x01020304)
    expect(buf).toEqual(new Uint8Array([1, 1, 2, 3, 4]))
    expect(b.decode(c, buf)).toEqual({ b: 0x01020304 })

    L.a.$write(buf, 0xab)
    expect(buf).toEqual(new Uint8Array([0, 0xab, 0, 0, 0]))
    expect(b.decode(c, buf)).toEqual({ a: 0xab })

    L.c.$write(buf, [9, 10])
    expect(buf).toEqual(new Uint8Array([2, 9, 10, 0, 0]))
    expect(b.decode(c, buf)).toEqual({ c: [9, 10] })
  })

  it('$write(undefined) is a no-op', () => {
    const buf = b.encode(c, { a: 5 })
    const before = buf.slice()
    L.b.$write(buf, undefined)
    L.c.$write(buf, undefined)
    expect(buf).toEqual(before)
  })

  it('$slice returns variant.s bytes at offset+1', () => {
    const buf = b.encode(c, { b: 0x01020304 })
    expect([...L.b.$slice(buf)]).toEqual([1, 2, 3, 4])
    expect(L.b.$slice(buf).buffer).toBe(buf.buffer)
    expect(L.a.$slice(buf).length).toBe(1)
  })

  it('$match dispatches to the active variant with a drillable Lens', () => {
    const pt = b.struct({ x: b.u8(), y: b.u8() })
    const o = b.keyed.fixed({ n: b.u8(), p: pt })
    const Lo = b.lens(o)
    const buf = b.encode(o, { p: { x: 11, y: 22 } })

    let seen: number | undefined
    Lo.$match({
      n: () => {
        throw new Error('wrong branch')
      },
      p: (v) => {
        seen = v.x.$read(buf) + v.y.$read(buf)
      },
    })(buf)
    expect(seen).toBe(33)
  })

  it('honours base offset', () => {
    const buf = new Uint8Array(c.s + 3)
    b.encode(c, { b: 0xcafebabe }, buf, 3)
    expect(L.b.$read(buf, 3)).toBe(0xcafebabe)
    expect(L.a.$read(buf, 3)).toBeUndefined()
  })

  it('bind: variant accessors take no buffer; $match yields BoundLens', () => {
    const pt = b.struct({ x: b.u8(), y: b.u8() })
    const o = b.keyed.fixed({ n: b.u8(), p: pt })
    const Lo = b.lens(o)
    const buf = b.encode(o, { p: { x: 1, y: 2 } })
    const bound = Lo.bind(buf)

    expect(bound.n.$read()).toBeUndefined()
    expect(bound.p.$read()).toEqual({ x: 1, y: 2 })
    expect(bound.p.$offset).toBe(1)
    expect(bound.p.$size).toBe(2)

    let got: { x: number; y: number } | undefined
    bound.$match({
      n: () => {
        throw new Error('wrong branch')
      },
      p: (v) => {
        got = { x: v.x.$read(), y: v.y.$read() }
      },
    })
    expect(got).toEqual({ x: 1, y: 2 })

    bound.n.$write(0xab)
    expect(b.decode(o, buf)).toEqual({ n: 0xab })
    expect(bound.p.$read()).toBeUndefined()
  })

  it('$match throws on out-of-range tag', () => {
    const buf = new Uint8Array(c.s)
    buf[0] = 9
    expect(() => L.$match({ a: () => {}, b: () => {}, c: () => {} })(buf)).toThrow(RangeError)
  })
})

describe('lens: typed.struct', () => {
  const c = b.typed.struct(['x', 'y', 'z'], Float32Array)
  const L = b.lens(c)

  it('unbound: parent $read/$write/$slice with offset+size metadata', () => {
    expect(L.$offset).toBe(0)
    expect(L.$size).toBe(12)
    const buf = b.encode(c, { x: 1.5, y: 2.5, z: 3.5 })
    expect(L.$read(buf)).toEqual({ x: 1.5, y: 2.5, z: 3.5 })
    L.$write(buf, { x: 4, y: 5, z: 6 })
    expect(b.decode(c, buf)).toEqual({ x: 4, y: 5, z: 6 })
  })

  it('bound: keys are direct getters into the bind-time TypedArray', () => {
    const buf = b.encode(c, { x: 1.5, y: 2.5, z: 3.5 })
    const bound = L.bind(buf)
    expect(bound.x).toBeCloseTo(1.5)
    expect(bound.y).toBeCloseTo(2.5)
    expect(bound.z).toBeCloseTo(3.5)
    console.log(bound.z)
  })

  it('bound: key setters write back through to the underlying buffer', () => {
    const buf = b.encode(c, { x: 1, y: 2, z: 3 })
    const bound = L.bind(buf)
    bound.y = 9.25
    expect(bound.y).toBeCloseTo(9.25)
    expect(b.decode(c, buf).y).toBeCloseTo(9.25)
    // Other keys untouched.
    expect(b.decode(c, buf).x).toBeCloseTo(1)
    expect(b.decode(c, buf).z).toBeCloseTo(3)
  })

  it('bound: honours base offset on writes', () => {
    const buf = new Uint8Array(c.s + 4)
    b.encode(c, { x: 10, y: 20, z: 30 }, buf, 4)
    const bound = L.bind(buf, 4)
    bound.x = 99
    expect(b.decode(c, buf.subarray(4)).x).toBeCloseTo(99)
  })

  it('bound: big-endian struct gets/sets the right wire bytes', () => {
    const cBe = b.typed.struct(['a', 'b'], Uint16Array, false)
    const buf = b.encode(cBe, { a: 0x1234, b: 0xabcd })
    expect(Array.from(buf)).toEqual([0x12, 0x34, 0xab, 0xcd])
    const bound = b.lens(cBe).bind(buf)
    expect(bound.a).toBe(0x1234)
    bound.b = 0x0102
    expect(Array.from(buf)).toEqual([0x12, 0x34, 0x01, 0x02])
  })

  it('bound: parent $write replaces all keys; bound view is a snapshot — re-bind to refresh', () => {
    const buf = b.encode(c, { x: 1, y: 2, z: 3 })
    const bound = L.bind(buf)
    bound.$write({ x: 9, y: 8, z: 7 })
    expect(L.bind(buf)).toMatchObject({ x: 9, y: 8, z: 7 })
  })
})

describe('lens: typed.array (sized)', () => {
  const c = b.typed.array(Uint32Array, 4, true)
  const L = b.lens(c)

  it('unbound: static length + whole-array $read/$write/$slice', () => {
    expect(L.length).toBe(4)
    expect(L.$size).toBe(16)
    expect(L.$offset).toBe(0)
    const buf = b.encode(c, new Uint32Array([10, 20, 30, 40]))
    expect([...L.$read(buf)]).toEqual([10, 20, 30, 40])
    L.$write(buf, new Uint32Array([1, 2, 3, 4]))
    expect([...b.decode(c, buf)]).toEqual([1, 2, 3, 4])
  })

  it('bound: length + $read returns the decoded TypedArray', () => {
    const buf = b.encode(c, new Uint32Array([5, 6, 7, 8]))
    const bound = L.bind(buf)
    expect(bound.length).toBe(4)
    expect([...bound.$read()]).toEqual([5, 6, 7, 8])
  })

  it('honours base offset', () => {
    const buf = new Uint8Array(c.s + 2)
    b.encode(c, new Uint32Array([1, 2, 3, 4]), buf, 2)
    expect([...L.$read(buf, 2)]).toEqual([1, 2, 3, 4])
  })

  it('typed.array nested in a struct: drills via struct.field.$read', () => {
    const cs = b.struct({ hdr: b.u8(), data: b.typed.array(Float32Array, 3) })
    const Ls = b.lens(cs)
    const buf = b.encode(cs, { hdr: 7, data: new Float32Array([1, 2, 3]) })
    expect(Ls.data.length).toBe(3)
    expect([...Ls.data.$read(buf)]).toEqual([1, 2, 3])
  })
})

describe('lens: tagged.fixed', () => {
  // Literal-tagged: discriminator (tag-index) is a separate byte written before the variant struct.
  const lit = b.tagged.fixed('kind', [
    b.struct({ kind: b.literal('a' as const), x: b.u32() }),
    b.struct({ kind: b.literal('b' as const), y: b.u16(), z: b.u16() }),
  ])

  it('$match dispatches via tag value with a BoundLens', () => {
    const L = b.lens(lit)
    const buf = b.encode(lit, { kind: 'a', x: 0x12345678 })
    let seen: number | undefined
    L.$match({
      a: (v) => {
        seen = v.x.$read()
      },
      b: () => {
        throw new Error('wrong branch')
      },
    })(buf)
    expect(seen).toBe(0x12345678)
  })

  it('$match throws on unknown tag value', () => {
    const L = b.lens(lit)
    const buf = new Uint8Array(lit.s)
    buf[0] = 9 // out-of-range tag index
    expect(() => L.$match({ a: () => {}, b: () => {} })(buf)).toThrow(RangeError)
  })

  it('bound.$match runs immediately and yields BoundLens to the active handler', () => {
    const L = b.lens(lit)
    const buf = b.encode(lit, { kind: 'b', y: 0x1111, z: 0x2222 })
    const bound = L.bind(buf)
    let got: { y: number; z: number } | undefined
    bound.$match({
      a: () => {
        throw new Error('wrong branch')
      },
      b: (v) => {
        got = { y: v.y.$read(), z: v.z.$read() }
      },
    })
    expect(got).toEqual({ y: 0x1111, z: 0x2222 })
  })

  // Constant-tagged: discriminator lives inside the variant struct at `key`.
  it('constant-tagged variants dispatch by decoded tag value', () => {
    const c = b.tagged.fixed('kind', [
      b.struct({ kind: b.constant(b.u8(), 0x10), v: b.u8() }),
      b.struct({ kind: b.constant(b.u8(), 0x20), v: b.u32() }),
    ])
    const L = b.lens(c)
    const buf = b.encode(c, { kind: 0x20, v: 0xdeadbeef })
    let seen: number | undefined
    L.$match({
      0x10: () => {
        throw new Error('wrong branch')
      },
      0x20: (v) => {
        seen = v.v.$read()
      },
    })(buf)
    expect(seen).toBe(0xdeadbeef)
  })

  it('honours base offset', () => {
    const L = b.lens(lit)
    const buf = new Uint8Array(lit.s + 3)
    b.encode(lit, { kind: 'a', x: 7 }, buf, 3)
    let seen: number | undefined
    L.$match({
      a: (v) => {
        seen = v.x.$read()
      },
      b: () => {},
    })(buf, 3)
    expect(seen).toBe(7)
  })
})
