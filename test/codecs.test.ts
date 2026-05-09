import { it, describe, expect, vi } from 'vitest'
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

describe('list', () => {
  it('empty', () => expect(rt(b.list(b.uint16()), [])).toEqual([]))
  it('many items', () => expect(rt(b.list(b.uint16()), [1, 2, 3, 4, 5])).toEqual([1, 2, 3, 4, 5]))
  it('nested lists', () => {
    const c = b.list(b.list(b.uint8()))
    expect(rt(c, [[1, 2], [], [3]])).toEqual([[1, 2], [], [3]])
  })
})

describe('array (fixed-length)', () => {
  it('round-trips a fixed-length array of fixed-size items', () => {
    const c = b.array(3, b.uint8())
    expect(rt(c, [1, 2, 3])).toEqual([1, 2, 3])
  })
  it('numeric .s equals len * inner.s (no length prefix)', () => {
    const c = b.array(4, b.uint16())
    expect(c.s).toBe(8)
    expect(b.encode(c, [1, 2, 3, 4]).length).toBe(8)
  })
  it('encodes contiguously without a length prefix', () => {
    const c = b.array(3, b.uint8())
    expect(b.encode(c, [0xaa, 0xbb, 0xcc])).toEqual(new Uint8Array([0xaa, 0xbb, 0xcc]))
  })
  it('len of 0 yields zero-byte codec', () => {
    const c = b.array(0, b.uint8())
    expect(c.s).toBe(0)
    expect(b.encode(c, [])).toEqual(new Uint8Array([]))
    expect(rt(c, [])).toEqual([])
  })
  it('encoder returns bytes written', () => {
    const c = b.array(3, b.uint16())
    expect(c.e(b.writer(), [1, 2, 3])).toBe(6)
  })
  it('composes inside a struct as a fixed-size field', () => {
    const c = b.struct({ tag: b.uint8(), bytes: b.array(4, b.uint8()) })
    expect(c.s).toBe(5)
    expect(rt(c, { tag: 1, bytes: [10, 20, 30, 40] })).toEqual({ tag: 1, bytes: [10, 20, 30, 40] })
  })
  it('nested fixed arrays remain fixed-size', () => {
    const c = b.array(2, b.array(3, b.uint8()))
    expect(c.s).toBe(6)
    expect(
      rt(c, [
        [1, 2, 3],
        [4, 5, 6],
      ]),
    ).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ])
  })
})

describe('map', () => {
  it('round-trips a Map<string, number>', () => {
    const c = b.map(b.utf8(), b.uint32())
    const v = new Map([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ])
    expect(rt(c, v)).toEqual(v)
  })
  it('empty map encodes to just the length prefix', () => {
    const c = b.map(b.utf8(), b.uint8())
    expect(b.encode(c, new Map())).toEqual(new Uint8Array([0, 0, 0, 0]))
    expect(rt(c, new Map())).toEqual(new Map())
  })
  it('preserves insertion order on round-trip', () => {
    const c = b.map(b.utf8(), b.uint8())
    const v = new Map([
      ['z', 1],
      ['a', 2],
      ['m', 3],
    ])
    expect([...rt(c, v).keys()]).toEqual(['z', 'a', 'm'])
  })
  it('supports custom length codec', () => {
    const c = b.map(b.uint8(), b.uint8(), { length: b.uint8() })
    const v = new Map([
      [1, 10],
      [2, 20],
    ])
    expect(b.encode(c, v)).toEqual(new Uint8Array([2, 1, 10, 2, 20]))
    expect(rt(c, v)).toEqual(v)
  })
  it('encoder returns bytes written', () => {
    const c = b.map(b.uint8(), b.uint16())
    expect(
      c.e(
        b.writer(),
        new Map([
          [1, 100],
          [2, 200],
        ]),
      ),
    ).toBe(4 + 2 * (1 + 2))
  })
  it('handles complex value codecs', () => {
    const c = b.map(b.utf8(), b.struct({ x: b.uint8(), y: b.uint8() }))
    const v = new Map([
      ['p', { x: 1, y: 2 }],
      ['q', { x: 3, y: 4 }],
    ])
    expect(rt(c, v)).toEqual(v)
  })
})

describe('set', () => {
  it('round-trips a Set<number>', () => {
    const c = b.set(b.uint16())
    const v = new Set([1, 2, 3])
    expect(rt(c, v)).toEqual(v)
  })
  it('empty set encodes to just the length prefix', () => {
    const c = b.set(b.utf8())
    expect(b.encode(c, new Set())).toEqual(new Uint8Array([0, 0, 0, 0]))
    expect(rt(c, new Set())).toEqual(new Set())
  })
  it('preserves insertion order on round-trip', () => {
    const c = b.set(b.utf8())
    const v = new Set(['z', 'a', 'm'])
    expect([...rt(c, v)]).toEqual(['z', 'a', 'm'])
  })
  it('supports custom length codec', () => {
    const c = b.set(b.uint8(), { length: b.uint8() })
    expect(b.encode(c, new Set([7, 8, 9]))).toEqual(new Uint8Array([3, 7, 8, 9]))
  })
  it('encoder returns bytes written', () => {
    const c = b.set(b.uint16())
    expect(c.e(b.writer(), new Set([1, 2, 3]))).toBe(4 + 6)
  })
  it('deduplicates on decode', () => {
    const c = b.set(b.uint8())
    const dup = new Uint8Array([0, 0, 0, 4, 1, 2, 1, 2])
    expect(b.decode(c, dup)).toEqual(new Set([1, 2]))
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
      a: b.list(b.uint16()),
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
    const c = b.taggedUnion({ n: b.uint8(), s: b.utf8(), a: b.list(b.bool()) })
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

describe('lazy', () => {
  it('round-trips a recursive tree', () => {
    type Tree = { v: number; c: Tree[] }
    const tree: b.BinCode<Tree> = b.lazy(() => b.struct({ v: b.uint32(), c: b.list(tree) }))
    const v: Tree = {
      v: 1,
      c: [
        { v: 2, c: [{ v: 3, c: [] }] },
        { v: 4, c: [] },
      ],
    }
    expect(rt(tree, v)).toEqual(v)
  })
  it('inner thunk is invoked lazily and only once', () => {
    let calls = 0
    const c = b.lazy(() => {
      calls++
      return b.uint8()
    })
    expect(calls).toBe(0)
    b.encode(c, 1)
    b.encode(c, 2)
    b.decode(c, new Uint8Array([3]))
    expect(calls).toBe(1)
  })
  it('supports mutually recursive schemas', () => {
    type A = { tag: 'a'; b?: B | undefined }
    type B = { tag: 'b'; a?: A | undefined }
    const a: b.DynamicSize<A> = b.lazy(() => b.struct({ tag: b.literal('a' as const), b: b.optional(bRef) }))
    const bRef: b.DynamicSize<B> = b.lazy(() => b.struct({ tag: b.literal('b' as const), a: b.optional(a) }))
    const v: A = { tag: 'a', b: { tag: 'b', a: { tag: 'a' } } }
    expect(rt(a, v)).toEqual(v)
  })
})

describe('transform', () => {
  it('round-trips Date through float64', () => {
    const date = b.transform(b.float64(), {
      encode: (d: Date) => d.getTime(),
      decode: (n) => new Date(n),
    })
    const v = new Date('2026-05-09T15:30:00Z')
    expect(rt(date, v)).toEqual(v)
  })
  it('preserves fixed size when wrapping a fixed codec', () => {
    const date = b.transform(b.float64(), {
      encode: (d: Date) => d.getTime(),
      decode: (n) => new Date(n),
    })
    expect(date.s).toBe(8)
    expect(b.encode(date, new Date()).length).toBe(8)
  })
  it('produces dynamic size when wrapping a dynamic codec', () => {
    const set = b.transform(b.list(b.utf8()), {
      encode: (s: Set<string>) => [...s],
      decode: (a) => new Set(a),
    })
    expect(typeof set.s).toBe('function')
    const v = new Set(['x', 'y', 'z'])
    expect(rt(set, v)).toEqual(v)
  })
  it('composes inside a struct', () => {
    const date = b.transform(b.float64(), {
      encode: (d: Date) => d.getTime(),
      decode: (n) => new Date(n),
    })
    const c = b.struct({ id: b.uint32(), at: date })
    const v = { id: 1, at: new Date('2026-01-01T00:00:00Z') }
    expect(rt(c, v)).toEqual(v)
  })
})

describe('flexibility extras', () => {
  it('decode honours offset', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint16() })
    const enc = b.encode(c, { a: 7, b: 0x1234 })
    const padded = new Uint8Array(enc.length + 5)
    padded.set(enc, 5)
    expect(b.decode(c, padded, 5)).toEqual({ a: 7, b: 0x1234 })
  })
  it('encode accepts an optional writer', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint16() })
    const w = b.writer(c.s)
    const out = b.encode(c, { a: 0xff, b: 0xabcd }, w)
    expect(out).toEqual(new Uint8Array([0xff, 0xab, 0xcd]))
  })
  it('encode auto-preallocates buffer for fixed-size codecs', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint16() })
    const out = b.encode(c, { a: 1, b: 2 })
    expect(out.length).toBe(c.s)
    expect(rt(c, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 })
  })
  it('array supports custom length codec', () => {
    const c = b.list(b.uint8(), { length: b.uint8() })
    const out = b.encode(c, [1, 2, 3])
    expect(out).toEqual(new Uint8Array([3, 1, 2, 3]))
    expect(b.decode(c, out)).toEqual([1, 2, 3])
  })
  it('bytes supports custom length codec', () => {
    const c = b.bytes({ length: b.uint16() })
    const v = new Uint8Array([0xaa, 0xbb])
    const out = b.encode(c, v)
    expect(out).toEqual(new Uint8Array([0, 2, 0xaa, 0xbb]))
    expect(b.decode(c, out)).toEqual(v)
  })
  it('utf8 supports custom length codec', () => {
    const c = b.utf8({ length: b.uint8() })
    const out = b.encode(c, 'hi')
    expect(out).toEqual(new Uint8Array([2, 0x68, 0x69]))
    expect(b.decode(c, out)).toBe('hi')
  })
})

describe('encoder returns bytes written', () => {
  it('primitives return their fixed size', () => {
    expect(b.uint8().e(b.writer(), 5)).toBe(1)
    expect(b.uint16().e(b.writer(), 5)).toBe(2)
    expect(b.uint32().e(b.writer(), 0xdeadbeef)).toBe(4)
    expect(b.float64().e(b.writer(), 1)).toBe(8)
    expect(b.bool().e(b.writer(), true)).toBe(1)
  })
  it('utf8 returns 4 + byte length', () => {
    expect(b.utf8().e(b.writer(), 'hi')).toBe(4 + 2)
    expect(b.utf8().e(b.writer(), '🦄')).toBe(4 + 4)
  })
  it('bytes returns 4 + length (dynamic) and n (fixed)', () => {
    expect(b.bytes().e(b.writer(), new Uint8Array([1, 2, 3]))).toBe(4 + 3)
    expect(b.bytes({ fixed: 4 }).e(b.writer(), new Uint8Array([1, 2, 3, 4]))).toBe(4)
  })
  it('literal returns 0', () => {
    expect(b.literal('x').e(b.writer(), 'x')).toBe(0)
  })
  it('optional/nullable presence prefix accounted for', () => {
    expect(b.optional(b.utf8()).e(b.writer(), undefined)).toBe(1)
    expect(b.optional(b.utf8()).e(b.writer(), 'x')).toBe(1 + 4 + 1)
    expect(b.nullable(b.utf8()).e(b.writer(), null)).toBe(1)
    expect(b.nullable(b.utf8()).e(b.writer(), 'x')).toBe(1 + 4 + 1)
  })
  it('array returns 4 + sum of items', () => {
    expect(b.list(b.uint16()).e(b.writer(), [1, 2, 3])).toBe(4 + 6)
    expect(b.list(b.utf8()).e(b.writer(), ['a', 'bc'])).toBe(4 + (4 + 1) + (4 + 2))
  })
  it('struct/tuple return sum of fields', () => {
    expect(b.struct({ a: b.uint8(), b: b.utf8() }).e(b.writer(), { a: 1, b: 'hi' })).toBe(1 + 4 + 2)
    expect(b.tuple(b.uint8(), b.utf8()).e(b.writer(), [1, 'hi'])).toBe(1 + 4 + 2)
  })
  it('unions return 1 + inner', () => {
    expect(b.taggedUnion({ n: b.uint8(), s: b.utf8() }).e(b.writer(), ['n', 7])).toBe(1 + 1)
    expect(b.taggedUnion({ n: b.uint8(), s: b.utf8() }).e(b.writer(), ['s', 'x'])).toBe(1 + 4 + 1)
    const du = b.descriminatedUnion('tag', [
      b.struct({ tag: b.literal('a' as const), v: b.uint8() }),
      b.struct({ tag: b.literal('b' as const), v: b.utf8() }),
    ])
    expect(du.e(b.writer(), { tag: 'a', v: 5 })).toBe(1 + 0 + 1)
    expect(du.e(b.writer(), { tag: 'b', v: 'x' })).toBe(1 + 0 + 4 + 1)
  })
  it('matches resulting Uint8Array length for arbitrary nested codec', () => {
    const c = b.struct({
      n: b.uint32(),
      s: b.utf8(),
      a: b.list(b.uint16()),
      o: b.optional(b.utf8()),
    })
    const v = { n: 5, s: 'hello', a: [1, 2, 3], o: 'opt' }
    const w = b.writer()
    expect(c.e(w, v)).toBe(w.flush().length)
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

describe('prepare', () => {
  it('utf8: size matches and write produces same bytes as encode', () => {
    const c = b.utf8()
    const p = b.prepare(c, 'hello')
    expect(p.size).toBe(4 + 5)
    const w = b.writer(p.size)
    expect(p.write(w)).toBe(p.size)
    expect(w.flush()).toEqual(b.encode(c, 'hello'))
  })
  it('struct: size and bytes match a normal encode', () => {
    const c = b.struct({ a: b.uint32(), b: b.utf8() })
    const v = { a: 7, b: 'world' }
    const p = b.prepare(c, v)
    expect(p.size).toBe(4 + 4 + 5)
    const w = b.writer(p.size)
    p.write(w)
    expect(w.flush()).toEqual(b.encode(c, v))
  })
  it('fixed codec: size short-circuits to c.s and write encodes once', () => {
    const c = b.struct({ a: b.uint8(), b: b.uint16() })
    const v = { a: 1, b: 2 }
    const p = b.prepare(c, v)
    expect(p.size).toBe(c.s)
    const w = b.writer(p.size)
    p.write(w)
    expect(w.flush()).toEqual(b.encode(c, v))
  })
  it('round-trip via prepare for various codecs', () => {
    const cases: Array<[b.BinCode<any>, any]> = [
      [b.utf8(), 'lickle'],
      [b.list(b.uint16()), [1, 2, 3]],
      [b.struct({ a: b.uint32(), b: b.utf8() }), { a: 9, b: 'x' }],
      [b.tuple(b.uint8(), b.utf8()), [1, 'y']],
      [b.optional(b.utf8()), 'maybe'],
      [b.optional(b.utf8()), undefined],
    ]
    for (const [c, v] of cases) {
      const p = b.prepare(c, v)
      const w = b.writer(p.size)
      p.write(w)
      expect(b.decode(c, w.flush())).toEqual(v)
    }
  })
})
