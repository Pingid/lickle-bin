import { describe, it, expect } from 'vitest'
import * as b from '../src/index.js'

describe('view: struct', () => {
  const c = b.struct({ a: b.uint8(), b: b.uint16(), c: b.int32() })
  const v = { a: 1, b: 0x1234, c: -42 }

  it('reads fields from buffer', () => {
    const v1 = b.view(c, b.encode(c, v))
    expect(v1.a).toBe(1)
    expect(v1.b).toBe(0x1234)
    expect(v1.c).toBe(-42)
  })
  it('writes fields back to buffer', () => {
    const buf = b.encode(c, v)
    const vw = b.view(c, buf)
    vw.a = 9
    vw.b = 0xbeef
    vw.c = 7
    expect(b.decode(c, buf)[0]).toEqual({ a: 9, b: 0xbeef, c: 7 })
  })
  it('partial object assignment via field setter on nested struct', () => {
    const cn = b.struct({ id: b.uint8(), pos: b.struct({ x: b.uint16(), y: b.uint16() }) })
    const buf = b.encode(cn, { id: 1, pos: { x: 10, y: 20 } })
    const vw = b.view(cn, buf)
    vw.pos = { x: 100 } as any
    expect(b.decode(cn, buf)[0]).toEqual({ id: 1, pos: { x: 100, y: 20 } })
  })
  it('honours offset', () => {
    const buf = new Uint8Array(c.s + 4)
    b.encodeInto(c, v, buf, 4)
    const vw = b.view(c, buf, 4)
    expect(vw.a).toBe(1)
    expect(vw.b).toBe(0x1234)
    expect(vw.c).toBe(-42)
  })
})

describe('view: curried form', () => {
  const c = b.struct({ a: b.uint8(), b: b.uint8() })
  it('returns a binder reusable across buffers', () => {
    const bind = b.view(c)
    const b1 = b.encode(c, { a: 1, b: 2 })
    const b2 = b.encode(c, { a: 9, b: 8 })
    expect(bind(b1).a).toBe(1)
    expect(bind(b2).a).toBe(9)
    expect(bind(b2).b).toBe(8)
  })
  it('binder honours offset', () => {
    const bind = b.view(c)
    const buf = new Uint8Array([0, 0, 5, 6])
    expect(bind(buf, 2).a).toBe(5)
    expect(bind(buf, 2).b).toBe(6)
  })
})

describe('view: array (fixed)', () => {
  const c = b.array(4, b.uint16())
  it('reads indices', () => {
    const buf = b.encode(c, [10, 20, 30, 40])
    const vw = b.view(c, buf)
    expect(vw[0]).toBe(10)
    expect(vw[3]).toBe(40)
  })
  it('writes indices', () => {
    const buf = b.encode(c, [1, 2, 3, 4])
    const vw = b.view(c, buf)
    vw[0] = 100
    vw[2] = 300
    expect(b.decode(c, buf)[0]).toEqual([100, 2, 300, 4])
  })
})

describe('view: tuple', () => {
  const c = b.tuple(b.uint8(), b.uint16(), b.int32())
  it('reads and writes by index', () => {
    const buf = b.encode(c, [1, 2, 3])
    const vw = b.view(c, buf)
    expect(vw[0]).toBe(1)
    expect(vw[1]).toBe(2)
    expect(vw[2]).toBe(3)
    vw[1] = 0x4242
    expect(b.decode(c, buf)[0]).toEqual([1, 0x4242, 3])
  })
})

describe('view: list (dynamic)', () => {
  const c = b.list(b.uint16())
  it('reads items and length', () => {
    const vw = b.view(c, b.encode(c, [1, 2, 3, 4, 5]))

    expect(vw.length).toBe(5)
    expect([...vw]).toEqual([1, 2, 3, 4, 5])
  })
  it('writes items in place', () => {
    const buf = b.encode(c, [1, 2, 3])
    const vw = b.view(c, buf)
    vw[0] = 9
    vw[2] = 99
    expect(b.decode(c, buf)[0]).toEqual([9, 2, 99])
  })
})

describe('view: struct containing list', () => {
  const c = b.struct({ id: b.uint8(), xs: b.list(b.uint16()) })
  it('reads nested list items', () => {
    const buf = b.encode(c, { id: 7, xs: [10, 20, 30] })
    const vw = b.view(c as any, buf) as any
    expect(vw.id).toBe(7)
    expect(vw.xs.length).toBe(3)
    expect([...vw.xs]).toEqual([10, 20, 30])
  })
  it('partial-list write via object indices', () => {
    const buf = b.encode(c, { id: 1, xs: [1, 2, 3] })
    const vw = b.view(c as any, buf) as any
    vw.xs = { 1: 200 }
    expect(b.decode(c, buf)[0]).toEqual({ id: 1, xs: [1, 200, 3] })
  })
  it('whole-list write of same length', () => {
    const buf = b.encode(c, { id: 1, xs: [1, 2, 3] })
    const vw = b.view(c as any, buf) as any
    vw.xs = [9, 8, 7]
    expect(b.decode(c, buf)[0]).toEqual({ id: 1, xs: [9, 8, 7] })
  })
  it('throws when whole-list write resizes', () => {
    const buf = b.encode(c, { id: 1, xs: [1, 2, 3] })
    const vw = b.view(c as any, buf) as any
    expect(() => (vw.xs = [1, 2])).toThrow(RangeError)
  })
})

describe('view: nested structs', () => {
  const c = b.struct({
    head: b.struct({ a: b.uint8(), b: b.uint8() }),
    tail: b.struct({ x: b.uint16(), y: b.uint16() }),
  })
  it('reads nested', () => {
    const buf = b.encode(c, { head: { a: 1, b: 2 }, tail: { x: 100, y: 200 } })
    const vw = b.view(c, buf)
    expect(vw.head.a).toBe(1)
    expect(vw.tail.y).toBe(200)
  })
  it('writes nested field via leaf setter', () => {
    const buf = b.encode(c, { head: { a: 1, b: 2 }, tail: { x: 100, y: 200 } })
    const vw = b.view(c, buf)
    vw.head.a = 9
    vw.tail.x = 0xabcd
    expect(b.decode(c, buf)[0]).toEqual({ head: { a: 9, b: 2 }, tail: { x: 0xabcd, y: 200 } })
  })
})

describe('view: array of structs (fixed)', () => {
  const item = b.struct({ x: b.uint8(), y: b.uint8() })
  const c = b.array(3, item)
  it('reads sub-views per index', () => {
    const buf = b.encode(c, [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ])
    const vw = b.view(c, buf)
    expect(vw[0]!.x).toBe(1)
    expect(vw[1]!.y).toBe(4)
    expect(vw[2]!.x).toBe(5)
  })
  it('writes through nested field setter', () => {
    const buf = b.encode(c, [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ])
    const vw = b.view(c, buf)
    vw[1]!.x = 99
    expect(b.decode(c, buf)[0]).toEqual([
      { x: 1, y: 2 },
      { x: 99, y: 4 },
      { x: 5, y: 6 },
    ])
  })
})

describe('view: list of structs', () => {
  const item = b.struct({ k: b.uint8(), v: b.uint16() })
  const c = b.list(item)
  it('reads each item as a sub-view', () => {
    const buf = b.encode(c, [
      { k: 1, v: 10 },
      { k: 2, v: 20 },
    ])
    const vw = b.view(c, buf)
    expect(vw.length).toBe(2)
    expect(vw[0]!.k).toBe(1)
    expect(vw[1]!.v).toBe(20)
  })
  it('writes via partial object on item slot', () => {
    const buf = b.encode(c, [
      { k: 1, v: 10 },
      { k: 2, v: 20 },
    ])
    const vw = b.view(c, buf)
    vw[1] = { v: 999 } as any
    expect(b.decode(c, buf)[0]).toEqual([
      { k: 1, v: 10 },
      { k: 2, v: 999 },
    ])
  })
})
