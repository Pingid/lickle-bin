import { it, describe, expect } from 'vitest'
import * as b from '../src/index.js'

const rt = <T>(c: b.BinCode<T>, v: T) => b.decode(c, b.encode(c, v))

describe('numeric boundaries', () => {
  it('uint min/max', () => {
    expect(rt(b.uint8(), 0)).toBe(0)
    expect(rt(b.uint8(), 255)).toBe(255)
    expect(rt(b.uint16(), 0)).toBe(0)
    expect(rt(b.uint16(), 65535)).toBe(65535)
    expect(rt(b.uint32(), 0)).toBe(0)
    expect(rt(b.uint32(), 4294967295)).toBe(4294967295)
  })
  it('int min/max (incl. negatives)', () => {
    expect(rt(b.int8(), -128)).toBe(-128)
    expect(rt(b.int8(), 127)).toBe(127)
    expect(rt(b.int16(), -32768)).toBe(-32768)
    expect(rt(b.int16(), 32767)).toBe(32767)
    expect(rt(b.int32(), -2147483648)).toBe(-2147483648)
    expect(rt(b.int32(), 2147483647)).toBe(2147483647)
  })
  it('bigint min/max', () => {
    expect(rt(b.bigInt64(), -0x8000000000000000n)).toBe(-0x8000000000000000n)
    expect(rt(b.bigInt64(), 0x7fffffffffffffffn)).toBe(0x7fffffffffffffffn)
    expect(rt(b.bigUint64(), 0n)).toBe(0n)
    expect(rt(b.bigUint64(), 0xffffffffffffffffn)).toBe(0xffffffffffffffffn)
  })
  it('bigint cast: number', () => {
    expect(rt(b.bigInt64({ cast: 'number' }), -42)).toBe(-42)
    expect(rt(b.bigUint64({ cast: 'number' }), 1234567890)).toBe(1234567890)
    expect(rt(b.bigUint64({ cast: 'number' }), Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER)
  })
  it('floats: special values round-trip', () => {
    expect(rt(b.float64(), Math.PI)).toBe(Math.PI)
    expect(Object.is(rt(b.float64(), -0), -0)).toBe(true)
    expect(rt(b.float64(), Infinity)).toBe(Infinity)
    expect(rt(b.float64(), -Infinity)).toBe(-Infinity)
    expect(Number.isNaN(rt(b.float64(), NaN))).toBe(true)
    expect(rt(b.float32(), 1.5)).toBe(1.5)
  })
})

describe('bool', () => {
  it('round-trips', () => {
    expect(rt(b.bool(), true)).toBe(true)
    expect(rt(b.bool(), false)).toBe(false)
    expect(b.encode(b.bool(), true)).toEqual(new Uint8Array([1]))
    expect(b.encode(b.bool(), false)).toEqual(new Uint8Array([0]))
  })
})

describe('utf8', () => {
  it('empty', () => expect(rt(b.utf8(), '')).toBe(''))
  it('unicode/multi-byte', () => {
    const s = '🦄 héllo 世界 שלום'
    expect(rt(b.utf8(), s)).toBe(s)
  })
  it('size matches encoded length', () => {
    const c = b.utf8()
    const v = '🦄'
    expect(b.encode(c, v).length).toBe(c.s(v))
  })
  it('fixed: exact length', () => {
    const c = b.utf8({ fixed: 5 })
    expect(c.s).toBe(5)
    expect(rt(c, 'hello')).toBe('hello')
  })
  it('fixed: strips trailing null padding on decode', () => {
    const c = b.utf8({ fixed: 5 })
    const buf = new Uint8Array(5)
    buf.set(new TextEncoder().encode('hi'))
    expect(b.decode(c, buf)).toBe('hi')
  })
})

describe('bytes', () => {
  it('dynamic: empty and non-empty', () => {
    expect(rt(b.bytes(), new Uint8Array())).toEqual(new Uint8Array())
    const v = new Uint8Array([1, 2, 3, 255, 0, 128])
    expect(rt(b.bytes(), v)).toEqual(v)
  })
  it('dynamic: size = u32 prefix + length', () => {
    const c = b.bytes()
    const v = new Uint8Array([1, 2, 3])
    expect(c.s(v)).toBe(4 + 3)
  })
  it('fixed: exact length', () => {
    const c = b.bytes({ fixed: 4 })
    expect(c.s).toBe(4)
    const v = new Uint8Array([10, 20, 30, 40])
    expect(rt(c, v)).toEqual(v)
  })
})

describe('literal', () => {
  it('zero-sized, returns fixed value', () => {
    const c = b.literal('hello' as const)
    expect(c.s).toBe(0)
    expect(c.value).toBe('hello')
    expect(b.encode(c, 'hello')).toEqual(new Uint8Array(0))
    expect(b.decode(c, new Uint8Array())).toBe('hello')
  })
})

describe('optional', () => {
  it('present and absent', () => {
    const c = b.optional(b.utf8())
    expect(rt<string | undefined>(c, undefined)).toBe(undefined)
    expect(rt<string | undefined>(c, 'x')).toBe('x')
    expect(b.encode<string | undefined>(c, undefined)).toEqual(new Uint8Array([0]))
    expect(b.encode(c, 'x')[0]).toBe(1)
  })
  it('size: 1 byte for absent, 1 + inner for present', () => {
    const c = b.optional(b.uint32())
    expect(c.s(undefined)).toBe(1)
    expect(c.s(5)).toBe(5)
  })
})

describe('nullable', () => {
  it('null and value', () => {
    const c = b.nullable(b.utf8())
    expect(rt(c, null)).toBe(null)
    expect(rt(c, 'x')).toBe('x')
    expect(b.encode(c, null)).toEqual(new Uint8Array([0]))
  })
})

describe('array', () => {
  it('empty', () => expect(rt(b.array(b.uint16()), [])).toEqual([]))
  it('many items', () => expect(rt(b.array(b.uint16()), [1, 2, 3, 4, 5])).toEqual([1, 2, 3, 4, 5]))
  it('nested arrays', () => {
    const c = b.array(b.array(b.uint8()))
    expect(rt(c, [[1, 2], [], [3]])).toEqual([[1, 2], [], [3]])
  })
})

describe('tuple', () => {
  it('mixed types', () => {
    const c = b.tuple(b.uint8(), b.utf8(), b.bool())
    expect(rt(c, [1, 'hi', true])).toEqual([1, 'hi', true])
  })
})

describe('struct', () => {
  it('preserves declaration order on encode', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint8() })
    expect(b.encode(c, { a: 1, b: 2 })).toEqual(new Uint8Array([1, 2]))
  })
  it('encoded length matches declared size', () => {
    const c = b.struct({
      n: b.uint32(),
      s: b.utf8(),
      a: b.array(b.uint16()),
      o: b.optional(b.utf8()),
    })
    const v = { n: 5, s: 'hello', a: [1, 2, 3], o: 'opt' }
    expect(b.encode(c, v).length).toBe(c.s(v))
  })
})

describe('partial', () => {
  it('round-trips with missing fields', () => {
    const c = b.partial(b.struct({ a: b.utf8(), b: b.utf8() }))
    expect(rt(c, {})).toEqual({})
    expect(rt(c, { a: 'x' })).toEqual({ a: 'x' })
    expect(rt(c, { a: 'x', b: 'y' })).toEqual({ a: 'x', b: 'y' })
  })
})

describe('intersection', () => {
  it('combines fields from multiple structs', () => {
    const c = b.intersection([b.struct({ a: b.uint8() }), b.struct({ b: b.utf8() })])
    expect(rt(c, { a: 1, b: 'hi' })).toEqual({ a: 1, b: 'hi' })
  })
})

describe('taggedUnion', () => {
  it('all variants round-trip', () => {
    const c = b.taggedUnion({ n: b.uint8(), s: b.utf8(), a: b.array(b.bool()) })
    expect(rt(c, ['n', 42])).toEqual(['n', 42])
    expect(rt(c, ['s', 'hi'])).toEqual(['s', 'hi'])
    expect(rt(c, ['a', [true, false]])).toEqual(['a', [true, false]])
  })
})

describe('descriminatedUnion', () => {
  it('all variants round-trip', () => {
    const c = b.descriminatedUnion('tag', [
      b.struct({ tag: b.literal('a' as const), v: b.uint8() }),
      b.struct({ tag: b.literal('b' as const), v: b.utf8() }),
    ])
    expect(rt(c, { tag: 'a', v: 5 })).toEqual({ tag: 'a', v: 5 })
    expect(rt(c, { tag: 'b', v: 'hi' })).toEqual({ tag: 'b', v: 'hi' })
  })
})

describe('json', () => {
  it('round-trips arbitrary structures', () => {
    const c = b.json<{ a: number; b: string[]; c: { d: boolean | null } }>()
    const v = { a: 5, b: ['x', 'y'], c: { d: null } }
    expect(rt(c, v)).toEqual(v)
  })
})

describe('writer/reader', () => {
  it('writer with known size pre-allocates buffer', () => {
    const w = b.writer(5)
    b.Uint8.e(w, 1)
    b.Uint32.e(w, 0xdeadbeef)
    expect(w.flush()).toEqual(new Uint8Array([1, 0xde, 0xad, 0xbe, 0xef]))
  })
  it('writer with unknown size grows dynamically', () => {
    const w = b.writer()
    b.Uint8.e(w, 0xab)
    b.Uint16.e(w, 0xcdef)
    expect(w.flush()).toEqual(new Uint8Array([0xab, 0xcd, 0xef]))
  })
  it('reader honours starting offset', () => {
    const buf = new Uint8Array([0xff, 0xff, 1, 2])
    const r = b.reader(buf, 2)
    expect(b.Uint8.d(r)).toBe(1)
    expect(b.Uint8.d(r)).toBe(2)
  })
})

describe('read/write helpers', () => {
  it('write multiple, read multiple', () => {
    const w = b.writer()
    b.write(w, b.uint8(), 7)
    b.write(w, b.utf8(), 'hi')
    b.write(w, b.bool(), true)
    const [, n, s, flag] = b.read(b.reader(w.flush()), b.uint8(), b.utf8(), b.bool())
    expect(n).toBe(7)
    expect(s).toBe('hi')
    expect(flag).toBe(true)
  })
})

describe('fixed-size composites', () => {
  it('struct: numeric .s when all fields fixed', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint16() })
    expect(c.s).toBe(3)
    expect(rt(c, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 })
    expect(b.encode(c, { a: 1, b: 2 }).length).toBe(3)
  })
  it('struct: function .s when any field is dynamic', () => {
    const c = b.struct({ a: b.uint8(), b: b.utf8() })
    expect(typeof c.s).toBe('function')
    expect(c.s({ a: 1, b: 'hi' })).toBe(1 + 4 + 2)
  })
  it('struct: nested all-fixed remains fixed', () => {
    const inner = b.struct({ a: b.uint8(), b: b.uint16() })
    const outer = b.struct({ inner })
    expect(outer.s).toBe(3)
    expect(rt(outer, { inner: { a: 1, b: 2 } })).toEqual({ inner: { a: 1, b: 2 } })
  })
  it('tuple: numeric .s when all elements fixed', () => {
    const c = b.tuple(b.uint8(), b.uint32())
    expect(c.s).toBe(5)
    expect(rt(c, [1, 2])).toEqual([1, 2])
  })
  it('tuple: function .s when any element is dynamic', () => {
    const c = b.tuple(b.uint8(), b.utf8())
    expect(typeof c.s).toBe('function')
  })
  it('intersection: numeric .s when all schemas fixed', () => {
    const c = b.intersection([b.struct({ a: b.uint8() }), b.struct({ b: b.uint16() })])
    expect(c.s).toBe(3)
    expect(rt(c, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 })
  })
  it('intersection: function .s when any schema is dynamic', () => {
    const c = b.intersection([b.struct({ a: b.uint8() }), b.struct({ b: b.utf8() })])
    expect(typeof c.s).toBe('function')
  })
  it('fixed codecs are usable with writer(size)', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint16() })
    const w = b.writer(c.s)
    c.e(w, { a: 0xff, b: 0x1234 })
    expect(w.flush()).toEqual(new Uint8Array([0xff, 0x12, 0x34]))
  })
})
