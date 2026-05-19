import { it, describe, expect } from 'vitest'
import * as b from '../src/index.js'

const rt = <T>(c: b.Codec<T>, v: T) => b.decode(c, b.encode(c, v))[0]

// const k = b._tagged_overlay('tag', [
//   b.struct({ tag: b.literal('a'), v: b.u8() }),
//   b.struct({ tag: b.literal('b'), v: b.utf8() }),
// ]);

describe('numeric boundaries', () => {
  it('uint min/max', () => {
    expect(rt(b.u8(), 0)).toBe(0)
    expect(rt(b.u8(), 255)).toBe(255)
    expect(rt(b.u16(), 0)).toBe(0)
    expect(rt(b.u16(), 65535)).toBe(65535)
    expect(rt(b.u32(), 0)).toBe(0)
    expect(rt(b.u32(), 4294967295)).toBe(4294967295)
  })
  it('int min/max (incl. negatives)', () => {
    expect(rt(b.i8(), -128)).toBe(-128)
    expect(rt(b.i8(), 127)).toBe(127)
    expect(rt(b.i16(), -32768)).toBe(-32768)
    expect(rt(b.i16(), 32767)).toBe(32767)
    expect(rt(b.i32(), -2147483648)).toBe(-2147483648)
    expect(rt(b.i32(), 2147483647)).toBe(2147483647)
  })
  it('bigint min/max', () => {
    expect(rt(b.i64(), -0x8000000000000000n)).toBe(-0x8000000000000000n)
    expect(rt(b.i64(), 0x7fffffffffffffffn)).toBe(0x7fffffffffffffffn)
    expect(rt(b.u64(), 0n)).toBe(0n)
    expect(rt(b.u64(), 0xffffffffffffffffn)).toBe(0xffffffffffffffffn)
  })
  it('floats: special values round-trip', () => {
    expect(rt(b.f64(), Math.PI)).toBe(Math.PI)
    expect(Object.is(rt(b.f64(), -0), -0)).toBe(true)
    expect(rt(b.f64(), Infinity)).toBe(Infinity)
    expect(rt(b.f64(), -Infinity)).toBe(-Infinity)
    expect(Number.isNaN(rt(b.f64(), NaN))).toBe(true)
    expect(rt(b.f32(), 1.5)).toBe(1.5)
  })
})

describe('decode: length-prefix DoS guard', () => {
  // A malicious length prefix should not be allowed to drive an unbounded
  // allocation. The decoder caps the claimed length by the remaining bytes
  // (1 byte minimum per item / pair).

  it('list (unsized item): rejects ln greater than remaining bytes', () => {
    const c = b.list(b.utf8())
    // Hand-craft: varint length 0xFF (1 byte), no payload.
    const buf = new Uint8Array([0xff, 0x01])
    expect(() => b.decode(c, buf)).toThrow(RangeError)
  })

  it('list (sized item): rejects ln * itemSize greater than remaining', () => {
    const c = b.list(b.u32())
    // Varint 100, then only 4 bytes of payload (would need 400)
    const buf = new Uint8Array([100, 0, 0, 0, 0])
    expect(() => b.decode(c, buf)).toThrow(RangeError)
  })

  it('framed(set): rejects ln greater than remaining', () => {
    const c = b.framed(b.set(b.utf8()))
    // Hand-craft: varint frame length 0xFF (2 bytes); frame extends past the buffer.
    const buf = new Uint8Array([0xff, 0x01])
    expect(() => b.decode(c, buf)).toThrow(RangeError)
  })

  it('framed(map): rejects frame length greater than remaining', () => {
    const c = b.framed(b.map(b.u8(), b.u8()))
    const buf = new Uint8Array(11)
    buf[0] = 200 // varint frame length 200 > 10 remaining
    expect(() => b.decode(c, buf)).toThrow(RangeError)
  })

  it('valid lengths still decode normally', () => {
    const c = b.list(b.u8())
    const buf = b.encode(c, [1, 2, 3, 4])
    expect(b.decode(c, buf)[0]).toEqual([1, 2, 3, 4])
  })

  it('huge attacker-controlled length is rejected before allocating', () => {
    const c = b.list(b.u8())
    // 5-byte varint encoding 0xffffffff, no payload.
    const buf = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x0f])
    expect(() => b.decode(c, buf)).toThrow(RangeError)
  })
})

describe('length-prefix overflow', () => {
  it('list: throws when length exceeds length codec range', () => {
    const c = b.list(b.u8(), { length: b.u8() })
    const big = new Array(256).fill(0)
    expect(() => b.encode(c, big)).toThrow(RangeError)
  })
  it('bytes: throws when payload length exceeds length codec range', () => {
    const c = b.framed(b.typed(Uint8Array), { length: b.u8() })
    expect(() => b.encode(c, new Uint8Array(256))).toThrow(RangeError)
  })
  it('utf8: throws when encoded length exceeds length codec range', () => {
    const c = b.framed(b.utf8(), { length: b.u8() })
    expect(() => b.encode(c, 'x'.repeat(256))).toThrow(RangeError)
  })
  it('varint: throws on negative or out-of-range values', () => {
    expect(() => b.encode(b.varint(), -1)).toThrow(RangeError)
    expect(() => b.encode(b.varint(), 0x100000000)).toThrow(RangeError)
  })
})

describe('varint', () => {
  it('round-trips boundaries', () => {
    for (const v of [0, 1, 127, 128, 16383, 16384, 0x1fffff, 0x200000, 0xfffffff, 0x10000000, 0xffffffff]) {
      expect(rt(b.varint(), v)).toBe(v)
    }
  })
  it('encodes 150 as 0x96 0x01 (LEB128)', () => {
    expect(b.encode(b.varint(), 150)).toEqual(new Uint8Array([0x96, 0x01]))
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

// describe('utf8', () => {
//   it('empty', () => expect(rt(b.utf8(), '')).toBe(''))
//   it('unicode/multi-byte', () => {
//     const s = '🦄 héllo 世界 שלום'
//     expect(rt(b.utf8(), s)).toBe(s)
//   })
//   it('fixed: exact length', () => {
//     const c = b.utf8({ size: 5 })
//     expect(rt(c, 'hello')).toBe('hello')
//   })
//   it('fixed: strips trailing null padding on decode', () => {
//     const c = b.utf8({ size: 5 })
//     const buf = new Uint8Array(5)
//     buf.set(new TextEncoder().encode('hi'))
//     expect(b.decode(c, buf)[0]).toBe('hi')
//   })
//   it('fixed: throws RangeError when encoded length exceeds size', () => {
//     const c = b.utf8({ size: 4 })
//     expect(() => b.encode(c, 'toolong')).toThrow(RangeError)
//   })
//   it('fixed: pads shorter strings with null bytes when pad is set', () => {
//     const c = b.utf8({ size: 5, pad: true })
//     const buf = new Uint8Array([1, 2, 3, 4, 5])
//     b.encodeInto(c, 'hi', buf)
//     expect(buf).toEqual(new Uint8Array([0x68, 0x69, 0, 0, 0]))
//     expect(b.decode(c, buf)[0]).toBe('hi')
//   })
//   it('fixed: without pad, leaves trailing bytes of caller buffer untouched', () => {
//     const c = b.utf8({ size: 5 })
//     const buf = new Uint8Array([1, 2, 3, 4, 5])
//     b.encodeInto(c, 'hi', buf)
//     expect(buf).toEqual(new Uint8Array([0x68, 0x69, 3, 4, 5]))
//   })
// })

describe('bytes', () => {
  it('dynamic: empty and non-empty', () => {
    expect(rt(b.framed(b.typed(Uint8Array)), new Uint8Array())).toEqual(new Uint8Array())
    const v = new Uint8Array([1, 2, 3, 255, 0, 128])
    expect(rt(b.framed(b.typed(Uint8Array)), v)).toEqual(v)
  })
  it('fixed: exact length', () => {
    const c = b.sized(b.typed(Uint8Array), 4)
    const v = new Uint8Array([10, 20, 30, 40])
    expect(rt(c, v)).toEqual(v)
  })
  it('fixed: throws on length mismatch without pad', () => {
    const c = b.sized(b.typed(Uint8Array), 4)
    expect(() => b.encode(c, new Uint8Array([1, 2]))).toThrow(RangeError)
    expect(() => b.encode(c, new Uint8Array([1, 2, 3, 4, 5]))).toThrow(RangeError)
  })
  it('fixed: pads shorter input when pad is set', () => {
    const c = b.padded(b.typed(Uint8Array), 4)
    expect(b.encode(c, new Uint8Array([1, 2]))).toEqual(new Uint8Array([1, 2, 0, 0]))
  })
})

describe('literal', () => {
  it('zero-sized, returns fixed value', () => {
    const c = b.literal('hello' as const)
    expect(b.encode(c, 'hello')).toEqual(new Uint8Array(0))
    expect(b.decode(c, new Uint8Array())[0]).toBe('hello')
  })
})

// describe('union', () => {
//   it('round-trips every variant', () => {
//     const c = b.union(b.literal('red'), b.literal('green'), b.literal('blue'))
//     expect(rt(c, 'red')).toBe('red')
//     expect(rt(c, 'green')).toBe('green')
//     expect(rt(c, 'blue')).toBe('blue')
//   })
//   it('1-byte sized, index follows declaration order', () => {
//     const c = b.union(b.literal('a'), b.literal('b'), b.literal('c'))
//     expect(c.s).toBe(1)
//     expect(b.encode(c, 'a')).toEqual(new Uint8Array([0]))
//     expect(b.encode(c, 'b')).toEqual(new Uint8Array([1]))
//     expect(b.encode(c, 'c')).toEqual(new Uint8Array([2]))
//   })
//   it('round-trips mixed primitive literals', () => {
//     const c = b.union(b.literal('a'), b.literal(1), b.literal(true))
//     expect(rt<'a' | 1 | true>(c, 'a')).toBe('a')
//     expect(rt<'a' | 1 | true>(c, 1)).toBe(1)
//     expect(rt<'a' | 1 | true>(c, true)).toBe(true)
//   })
//   it('encode rejects non-member values', () => {
//     const c = b.union(b.literal('a'), b.literal('b'))
//     expect(() => b.encode(c, 'c' as any)).toThrow(/not a member/)
//   })
//   it('decode rejects out-of-range tag index', () => {
//     const c = b.union(b.literal('a'), b.literal('b'))
//     expect(() => b.decode(c, new Uint8Array([2]))).toThrow(/out of bounds/)
//   })
//   it('throws at construction on duplicate variants', () => {
//     expect(() => b.union(b.literal('a'), b.literal('a'))).toThrow(/duplicate/)
//   })
//   it('throws at construction on empty variant list', () => {
//     expect(() => (b.union as any)()).toThrow(/at least one variant/)
//   })
//   it('composes inside a struct (1 sized byte)', () => {
//     const c = b.struct({
//       kind: b.union(b.literal('img'), b.literal('vid')),
//       n: b.u16(),
//     })
//     expect(c.s).toBe(3)
//     expect(rt(c, { kind: 'vid', n: 42 })).toEqual({ kind: 'vid', n: 42 })
//     expect(b.encode(c, { kind: 'vid', n: 0 })[0]).toBe(1)
//   })
// })

describe('optional', () => {
  it('present and absent', () => {
    const c = b.optional(b.utf8())
    expect(rt<string | undefined>(c, undefined)).toBe(undefined)
    expect(rt<string | undefined>(c, 'x')).toBe('x')
    expect(b.encode<string | undefined>(c, undefined)).toEqual(new Uint8Array([0]))
    expect(b.encode(c, 'x')[0]).toBe(1)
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
  it('empty', () => expect(rt(b.list(b.u16()), [])).toEqual([]))
  it('many items', () => expect(rt(b.list(b.u16()), [1, 2, 3, 4, 5])).toEqual([1, 2, 3, 4, 5]))
  it('nested lists', () => {
    const c = b.list(b.list(b.u8()))
    expect(rt(c, [[1, 2], [], [3]])).toEqual([[1, 2], [], [3]])
  })
})

describe('array (fixed-length)', () => {
  it('round-trips a fixed-length array of fixed-size items', () => {
    const c = b.array(b.u8(), 3)
    expect(rt(c, [1, 2, 3])).toEqual([1, 2, 3])
  })
  it('encodes contiguously without a length prefix', () => {
    const c = b.array(b.u8(), 3)
    expect(b.encode(c, [0xaa, 0xbb, 0xcc])).toEqual(new Uint8Array([0xaa, 0xbb, 0xcc]))
  })
  it('len of 0 yields zero-byte codec', () => {
    const c = b.array(b.u8(), 0)
    expect(b.encode(c, [])).toEqual(new Uint8Array([]))
    expect(rt(c, [])).toEqual([])
  })
  it('composes inside a struct as a fixed-size field', () => {
    const c = b.struct({ tag: b.u8(), bytes: b.array(b.u8(), 4) })
    expect(rt(c, { tag: 1, bytes: [10, 20, 30, 40] })).toEqual({ tag: 1, bytes: [10, 20, 30, 40] })
  })
  it('nested fixed arrays round-trip', () => {
    const c = b.array(b.array(b.u8(), 3), 2)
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
    const c = b.map(b.utf8(), b.u32())
    const v = new Map([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ])
    expect(rt(c, v)).toEqual(v)
  })
  it('empty map encodes to empty buffer', () => {
    const c = b.map(b.utf8(), b.u8())
    expect(b.encode(c, new Map())).toEqual(new Uint8Array([]))
    expect(rt(c, new Map())).toEqual(new Map())
  })
  it('preserves insertion order on round-trip', () => {
    const c = b.map(b.utf8(), b.u8())
    const v = new Map([
      ['z', 1],
      ['a', 2],
      ['m', 3],
    ])
    expect([...rt(c, v).keys()]).toEqual(['z', 'a', 'm'])
  })
  it('framed wrapper adds a length prefix', () => {
    const c = b.framed(b.map(b.u8(), b.u8()))
    const v = new Map([
      [1, 10],
      [2, 20],
    ])
    // varint frame length 4, then 4 bytes of pairs
    expect(b.encode(c, v)).toEqual(new Uint8Array([4, 1, 10, 2, 20]))
    expect(rt(c, v)).toEqual(v)
  })
  it('handles complex value codecs', () => {
    const c = b.map(b.utf8(), b.struct({ x: b.u8(), y: b.u8() }))
    const v = new Map([
      ['p', { x: 1, y: 2 }],
      ['q', { x: 3, y: 4 }],
    ])
    expect(rt(c, v)).toEqual(v)
  })
})

describe('set', () => {
  it('round-trips a Set<number>', () => {
    const c = b.set(b.u16())
    const v = new Set([1, 2, 3])
    expect(rt(c, v)).toEqual(v)
  })
  it('empty set encodes to empty buffer', () => {
    const c = b.set(b.utf8())
    expect(b.encode(c, new Set())).toEqual(new Uint8Array([]))
    expect(rt(c, new Set())).toEqual(new Set())
  })
  it('preserves insertion order on round-trip', () => {
    const c = b.set(b.utf8())
    const v = new Set(['z', 'a', 'm'])
    expect([...rt(c, v)]).toEqual(['z', 'a', 'm'])
  })
  it('framed wrapper adds a length prefix', () => {
    const c = b.framed(b.set(b.u8()))
    expect(b.encode(c, new Set([7, 8, 9]))).toEqual(new Uint8Array([3, 7, 8, 9]))
  })
  it('deduplicates on decode', () => {
    const c = b.set(b.u8())
    const dup = new Uint8Array([1, 2, 1, 2])
    expect(b.decode(c, dup)[0]).toEqual(new Set([1, 2]))
  })
})

describe('tuple', () => {
  it('mixed types', () => {
    const c = b.tuple(b.u8(), b.utf8(), b.bool())
    expect(rt(c, [1, 'hi', true])).toEqual([1, 'hi', true])
  })
})

describe('struct', () => {
  it('preserves declaration order on encode', () => {
    const c = b.struct({ a: b.u8(), b: b.u8() })
    expect(b.encode(c, { a: 1, b: 2 })).toEqual(new Uint8Array([1, 2]))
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
    const c = b.intersect(b.struct({ a: b.u8() }), b.struct({ b: b.utf8() }))
    expect(rt(c, { a: 1, b: 'hi' })).toEqual({ a: 1, b: 'hi' })
  })
})

describe('tagged', () => {
  it('all variants round-trip', () => {
    const c = b.tagged('tag', [
      b.struct({ tag: b.literal('a' as const), v: b.u8() }),
      b.struct({ tag: b.literal('b' as const), v: b.utf8() }),
    ])
    expect(rt(c, { tag: 'a', v: 5 })).toEqual({ tag: 'a', v: 5 })
    expect(rt(c, { tag: 'b', v: 'hi' })).toEqual({ tag: 'b', v: 'hi' })
  })
  it('supports custom tag codec', () => {
    const c = b.tagged(
      'tag',
      [b.struct({ tag: b.literal('a' as const), v: b.u8() }), b.struct({ tag: b.literal('b' as const), v: b.u8() })],
      { tag: b.u16() },
    )
    expect(b.encode(c, { tag: 'b', v: 7 })).toEqual(new Uint8Array([0, 1, 7]))
    expect(rt(c, { tag: 'a', v: 5 })).toEqual({ tag: 'a', v: 5 })
  })
})

describe('overlay', () => {
  const c = b.overlay({ a: b.u8(), b: b.u32(), c: b.array(b.u8(), 2) })

  it('is sized to 1 + max(variant.s)', () => {
    expect(c.s).toBe(1 + 4)
  })

  it('round-trips each variant', () => {
    expect(rt(c, { a: 7 })).toEqual({ a: 7 })
    expect(rt(c, { b: 0xdeadbeef })).toEqual({ b: 0xdeadbeef })
    expect(rt(c, { c: [9, 10] })).toEqual({ c: [9, 10] })
  })

  it('encodes tag byte + zero-padded payload to the slot size', () => {
    expect(b.encode(c, { a: 0xab })).toEqual(new Uint8Array([0, 0xab, 0, 0, 0]))
    expect(b.encode(c, { b: 0x01020304 })).toEqual(new Uint8Array([1, 1, 2, 3, 4]))
    expect(b.encode(c, { c: [0xaa, 0xbb] })).toEqual(new Uint8Array([2, 0xaa, 0xbb, 0, 0]))
  })

  it('encode rejects when no variant is set', () => {
    expect(() => b.encode(c, {} as any)).toThrow(/no variant set/)
  })

  it('ignores keys whose value is undefined', () => {
    expect(b.encode(c, { a: 1, b: undefined } as any)).toEqual(new Uint8Array([0, 1, 0, 0, 0]))
  })

  it('decode throws on out-of-range tag index', () => {
    const buf = new Uint8Array([9, 0, 0, 0, 0])
    expect(() => b.decode(c, buf)).toThrow(/out of bounds/)
  })

  it('decode throws on truncated buffer', () => {
    expect(() => b.decode(c, new Uint8Array([0, 1]))).toThrow(RangeError)
  })

  it('composes inside a struct as a fixed-size field', () => {
    const s = b.struct({ tag: b.u8(), body: c })
    expect(s.s).toBe(1 + (1 + 4))
    expect(rt(s, { tag: 1, body: { b: 42 } })).toEqual({ tag: 1, body: { b: 42 } })
  })

  it('throws at construction on empty variants', () => {
    expect(() => b.overlay({} as any)).toThrow(/at least one variant/)
  })

  it('throws at construction on a non-sized variant', () => {
    expect(() => b.overlay({ a: b.utf8() } as any)).toThrow(/must be sized/)
  })

  it('throws at construction on >256 variants', () => {
    const tooMany: Record<string, b.Codec<number>> = {}
    for (let i = 0; i < 257; i++) tooMany[`v${i}`] = b.u8()
    expect(() => b.overlay(tooMany as any)).toThrow(/max 256 variants/)
  })

  it('reports variant path in trace mode when an inner decode fails', () => {
    const fail = b.imap(
      b.u8(),
      () => {
        throw new RangeError('boom')
      },
      (v: number) => v,
    )
    const inner = b.overlay({ a: b.u8(), b: fail })
    const outer = b.struct({ x: inner })
    try {
      b.decode(outer, new Uint8Array([1, 0]), { trace: true })
      throw new Error('expected throw')
    } catch (e) {
      expect(e).toBeInstanceOf(b.DecodeError)
      expect((e as b.DecodeError).path).toEqual(['x', 'b'])
    }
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
    b.u8().e(w, 1)
    b.u32().e(w, 0xdeadbeef)
    expect(w.flush()).toEqual(new Uint8Array([1, 0xde, 0xad, 0xbe, 0xef]))
  })
  it('writer(size).flush() returns only the written prefix, not the full preallocated buffer', () => {
    const w = b.writer(10)
    b.u8().e(w, 0xab)
    b.u8().e(w, 0xcd)
    expect(w.flush()).toEqual(new Uint8Array([0xab, 0xcd]))
  })
  it('writer with unknown size grows dynamically', () => {
    const w = b.writer()
    b.u8().e(w, 0xab)
    b.u16().e(w, 0xcdef)
    expect(w.flush()).toEqual(new Uint8Array([0xab, 0xcd, 0xef]))
  })
  it('writer(size): throws RangeError when a composite write overflows', () => {
    // Composite encoders call `_grow` before writing — so overflow surfaces as
    // a clear "writer: out of space" instead of a DataView error.
    const c = b.struct({ a: b.u32(), b: b.u32() })
    const w = b.writer(6) // 6 < 8 needed
    expect(() => b.encode(c, { a: 1, b: 2 }, w)).toThrow(/writer: out of space/)
  })
  it('reader honours starting offset', () => {
    const buf = new Uint8Array([0xff, 0xff, 1, 2])
    const r = b.reader(buf, 2)
    expect(b.u8().d(r)).toBe(1)
    expect(b.u8().d(r)).toBe(2)
  })
})

describe('writer(buf): wraps an existing buffer', () => {
  it('writes into a Uint8Array view and flushes the written prefix', () => {
    const ab = new ArrayBuffer(16)
    const w = b.writer(new Uint8Array(ab, 4, 8))
    b.u32().e(w, 0xdeadbeef)
    b.u32().e(w, 0xcafebabe)
    expect(w.flush()).toEqual(new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0xca, 0xfe, 0xba, 0xbe]))
    expect(new Uint8Array(ab)).toEqual(
      new Uint8Array([0, 0, 0, 0, 0xde, 0xad, 0xbe, 0xef, 0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0]),
    )
  })
  it('throws a clear RangeError on overflow (via composite encoder)', () => {
    const c = b.struct({ a: b.u32(), b: b.u32() })
    const w = b.writer(new Uint8Array(6))
    expect(() => b.encode(c, { a: 1, b: 2 }, w)).toThrow(/writer: out of space/)
  })
  it('{ trust: true } skips the bounds check (caller proves capacity)', () => {
    const buf = new Uint8Array(4)
    const w = b.writer(buf, { trust: true })
    b.u32().e(w, 0x01020304)
    expect(buf).toEqual(new Uint8Array([1, 2, 3, 4]))
  })
  it('flush returns a view, not a copy', () => {
    const buf = new Uint8Array(4)
    const w = b.writer(buf)
    b.u16().e(w, 0xabcd)
    const out = w.flush()
    expect(out.buffer).toBe(buf.buffer)
    expect(out.length).toBe(2)
  })
})

describe('encodeInto: capacity guard', () => {
  it('throws RangeError with clear message when the buffer is too small', () => {
    const c = b.struct({ a: b.u32(), b: b.u32() })
    const buf = new Uint8Array(6)
    expect(() => b.encodeInto(c, { a: 1, b: 2 }, buf)).toThrow(/writer: out of space/)
  })
  it('throws when offset leaves insufficient room (via composite encoder)', () => {
    const c = b.struct({ a: b.u32(), b: b.u32() })
    const buf = new Uint8Array(10)
    expect(() => b.encodeInto(c, { a: 1, b: 2 }, buf, 5)).toThrow(/writer: out of space/)
  })
  it('succeeds when there is exactly enough room', () => {
    const buf = new Uint8Array(4)
    expect(b.encodeInto(b.u32(), 0x01020304, buf)).toBe(4)
    expect(buf).toEqual(new Uint8Array([1, 2, 3, 4]))
  })
})

describe('read/write helpers', () => {
  it('write multiple, read multiple', () => {
    const w = b.writer()
    b.write(w, b.u8(), 7)
    b.write(w, b.utf8(), 'hi')
    b.write(w, b.bool(), true)
    const [n, s, flag] = b.read(b.reader(w.flush()), b.u8(), b.utf8(), b.bool())
    expect(n).toBe(7)
    expect(s).toBe('hi')
    expect(flag).toBe(true)
  })
})

describe('lazy', () => {
  it('round-trips a recursive tree', () => {
    type Tree = { v: number; c: Tree[] }
    const tree: b.Codec<Tree> = b.lazy(() => b.struct({ v: b.u32(), c: b.list(tree) }))
    const v: Tree = {
      v: 1,
      c: [
        { v: 2, c: [{ v: 3, c: [] }] },
        { v: 4, c: [] },
      ],
    }
    expect(rt(tree, v)).toEqual(v)
  })
  it('supports mutually recursive schemas', () => {
    type A = { tag: 'a'; b?: B | undefined }
    type B = { tag: 'b'; a?: A | undefined }
    const a: b.Codec<A> = b.lazy(() => b.struct({ tag: b.literal('a' as const), b: b.optional(bRef) }))
    const bRef: b.Codec<B> = b.lazy(() => b.struct({ tag: b.literal('b' as const), a: b.optional(a) }))
    const v: A = { tag: 'a', b: { tag: 'b', a: { tag: 'a' } } }
    expect(rt(a, v)).toEqual(v)
  })
})

describe('transform', () => {
  const date = b.imap(
    b.f64(),
    (n) => new Date(n),
    (d) => d.getTime(),
  )
  // const buf = new Uint8Array(4)
  // const s = b.encodeInto(b.uint16(), 10, buf)
  // console.log(b.decode(b.uint32(), buf, 0)[0])

  it('round-trips Date through float64', () => {
    const v = new Date('2026-05-09T15:30:00Z')
    expect(rt(date, v)).toEqual(v)
  })
  it('preserves fixed size when wrapping a fixed codec', () => {
    expect(b.encode(date, new Date()).length).toBe(8)
  })
  it('produces dynamic size when wrapping a dynamic codec', () => {
    const set = b.imap(
      b.list(b.utf8()),
      (a) => new Set(a),
      (s: Set<string>) => [...s],
    )

    const v = new Set(['x', 'y', 'z'])
    expect(rt(set, v)).toEqual(v)
  })
  it('composes inside a struct', () => {
    const c = b.struct({ id: b.u32(), at: date })
    const v = { id: 1, at: new Date('2026-01-01T00:00:00Z') }
    expect(rt(c, v)).toEqual(v)
  })
})

describe('flexibility extras', () => {
  it('decode honours offset', () => {
    const c = b.struct({ a: b.u8(), b: b.u16() })
    const enc = b.encode(c, { a: 7, b: 0x1234 })
    const padded = new Uint8Array(enc.length + 5)
    padded.set(enc, 5)
    expect(b.decode(c, padded, 5)[0]).toEqual({ a: 7, b: 0x1234 })
  })
  it('encode accepts an optional writer', () => {
    const c = b.struct({ a: b.u8(), b: b.u16() })
    const w = b.writer(c.s)
    const out = b.encode(c, { a: 0xff, b: 0xabcd }, w)
    expect(out).toEqual(new Uint8Array([0xff, 0xab, 0xcd]))
  })
  it('encode auto-preallocates buffer for fixed-size codecs', () => {
    const c = b.struct({ a: b.u8(), b: b.u16() })
    const out = b.encode(c, { a: 1, b: 2 })
    expect(out.length).toBe(c.s)
    expect(rt(c, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 })
  })
  it('array supports custom length codec', () => {
    const c = b.list(b.u8(), { length: b.u8() })
    const out = b.encode(c, [1, 2, 3])
    expect(out).toEqual(new Uint8Array([3, 1, 2, 3]))
    expect(b.decode(c, out)[0]).toEqual([1, 2, 3])
  })
  it('bytes supports custom length codec', () => {
    const c = b.framed(b.typed(Uint8Array), { length: b.u16() })
    const v = new Uint8Array([0xaa, 0xbb])
    const out = b.encode(c, v)
    expect(out).toEqual(new Uint8Array([0, 2, 0xaa, 0xbb]))
    expect(b.decode(c, out)[0]).toEqual(v)
  })
  it('utf8 supports custom length codec', () => {
    const c = b.utf8({ length: b.u8() })
    const out = b.encode(c, 'hi')
    expect(out).toEqual(new Uint8Array([2, 0x68, 0x69]))
    expect(b.decode(c, out)[0]).toBe('hi')
  })
})

describe('frame-boundary respect (rule: non-sized codecs check r.expects)', () => {
  it('varint inside a tight frame rejects continuation past frame end', () => {
    const c = b.framed(b.varint(), { length: b.u8() })
    // frame length=1; varint sees continuation bit set, second byte lives past the frame
    expect(() => b.decode(c, new Uint8Array([1, 0x80, 0x00]))).toThrow(RangeError)
  })

  it('optional inside a 0-byte frame rejects (presence tag has no room)', () => {
    const c = b.framed(b.optional(b.u8()), { length: b.u8() })
    expect(() => b.decode(c, new Uint8Array([0, 0]))).toThrow(RangeError)
  })

  it('nullable inside a 0-byte frame rejects', () => {
    const c = b.framed(b.nullable(b.u8()), { length: b.u8() })
    expect(() => b.decode(c, new Uint8Array([0, 0]))).toThrow(RangeError)
  })

  it('framed: sized inner larger than frame is rejected', () => {
    // frame length=0 but inner u8 needs 1 — bare sized e/d skip the check,
    // so framed (the wrapper) owns it.
    const c = b.framed(b.u8(), { length: b.u8() })
    expect(() => b.decode(c, new Uint8Array([0, 99]))).toThrow(RangeError)
  })

  it('framed: encoding into an exactly-sized buffer works for sized inner', () => {
    // 1-byte varint length + 4-byte u32 = 5 bytes total; the wrapper must
    // pre-grow for the sized inner, not only for the length-prefix slot.
    const c = b.framed(b.u32())
    const w = b.writer(new Uint8Array(5))
    expect(b.encode(c, 0xdeadbeef, w)).toEqual(new Uint8Array([4, 0xde, 0xad, 0xbe, 0xef]))
  })
})

describe('decode error context', () => {
  const expectDecodeError = (fn: () => unknown, path: string, offset: number) => {
    try {
      fn()
      throw new Error('expected decode to throw')
    } catch (e) {
      expect(e).toBeInstanceOf(b.DecodeError)
      const de = e as b.DecodeError
      expect(de.message).toContain(`failed decoding '${path}'`)
      expect(de.message).toContain(`at offset ${offset}`)
      expect(de.path).toEqual(
        path
          .split(/(\[\d+\]|\.)/)
          .filter((s) => s && s !== '.')
          .map((s) => (s.startsWith('[') ? Number(s.slice(1, -1)) : s)),
      )
      expect(de.offset).toBe(offset)
      expect(de.cause).toBeInstanceOf(Error)
    }
  }

  it('fast path: throws plain RangeError without trace', () => {
    const c = b.struct({ a: b.u32() })
    expect(() => b.decode(c, new Uint8Array(2))).toThrow(RangeError)
    expect(() => b.decode(c, new Uint8Array(2))).not.toThrow(b.DecodeError)
  })

  it('struct: reports field path on truncated buffer', () => {
    const c = b.struct({ a: b.u8(), b: b.varint() })
    // u8=1, then truncated multi-byte varint (continuation bit set, next byte missing)
    expectDecodeError(() => b.decode(c, new Uint8Array([1, 0x80]), { trace: true }), 'b', 1)
  })

  it('nested struct: reports dotted field path', () => {
    const c = b.struct({ outer: b.struct({ inner: b.varint() }) })
    expectDecodeError(() => b.decode(c, new Uint8Array([0x80]), { trace: true }), 'outer.inner', 0)
  })

  it('list of sized struct: stops at the element (sized composites fail at pre-check)', () => {
    const c = b.list(b.struct({ id: b.u32() }))
    const buf = b.encode(c, [{ id: 1 }, { id: 2 }]).slice(0, 7)
    expectDecodeError(() => b.decode(c, buf, { trace: true }), '[1]', 5)
  })

  it('list of dynamic struct: drills into the field that ran out of bytes', () => {
    const c = b.list(b.struct({ id: b.varint() }))
    // 2-byte varints (id=128 → 0x80 0x01) keep enough room past the DoS guard for the
    // list to start iterating; item [1] then truncates inside its `.id` varint.
    const buf = b.encode(c, [{ id: 128 }, { id: 128 }]).slice(0, 4)
    // varint starts at offset 3 (len=1 + item0=2) and runs out trying to read its 2nd byte.
    expectDecodeError(() => b.decode(c, buf, { trace: true }), '[1].id', 3)
  })

  it('tuple: reports element index', () => {
    const c = b.tuple(b.u8(), b.varint())
    expectDecodeError(() => b.decode(c, new Uint8Array([1, 0x80]), { trace: true }), '[1]', 1)
  })

  it('array: reports the array field (sized composite, no per-element drill)', () => {
    // `array` requires Sized items, so the array itself is always sized — trace stops at
    // the array field rather than drilling to an index.
    const c = b.struct({ arr: b.array(b.u32(), 3), _: b.utf8() })
    const buf = b.encode(c, { arr: [1, 2, 3], _: '' }).slice(0, 9)
    expectDecodeError(() => b.decode(c, buf, { trace: true }), 'arr', 0)
  })

  it('set: reports element index', () => {
    const c = b.set(b.u32())
    // 8 bytes (2× u32) truncated to 6 → second element starts at offset 4.
    const buf = b.encode(c, new Set([1, 2])).slice(0, 6)
    expectDecodeError(() => b.decode(c, buf, { trace: true }), '[1]', 4)
  })

  it('tagged with sized variant: stops at the variant tag', () => {
    const c = b.tagged('kind', [
      b.struct({ kind: b.literal('a' as const), n: b.u8() }),
      b.struct({ kind: b.literal('b' as const), n: b.u32() }),
    ])
    const buf = new Uint8Array([1, 0, 0])
    expectDecodeError(() => b.decode(c, buf, { trace: true }), 'b', 1)
  })

  it('tagged with dynamic variant: drills into the failing field', () => {
    const c = b.tagged('kind', [
      b.struct({ kind: b.literal('a' as const), n: b.u8() }),
      b.struct({ kind: b.literal('b' as const), n: b.varint() }),
    ])
    const buf = new Uint8Array([1, 0x80])
    expectDecodeError(() => b.decode(c, buf, { trace: true }), 'b.n', 1)
  })

  it('preserves original cause', () => {
    const c = b.struct({ a: b.u32() })
    try {
      b.decode(c, new Uint8Array(2), { trace: true })
    } catch (e) {
      expect(e).toBeInstanceOf(b.DecodeError)
      expect((e as b.DecodeError).cause).toBeInstanceOf(RangeError)
    }
  })

  it('fallback restores trace path on inner failure (does not leak into siblings)', () => {
    // fallback over a dynamic composite: the inner traceChild pushes its segment onto
    // the path stack and only pops on success. Without the fix, the segment stays on
    // the stack after fallback catches, polluting paths of later siblings.
    // (Inner must be unsized so trace actually enters its d() — sized children are
    // pre-checked by traceChild before fallback gets a chance to run.)
    const c = b.struct({
      a: b.fallback(b.struct({ inner: b.varint() }), { inner: 0 }),
      b: b.varint(),
    })
    try {
      // a's inner varint fails (continuation bit, no next byte) → fallback rewinds to 0,
      // then b's varint reads the same continuation byte and runs out of input.
      b.decode(c, new Uint8Array([0x80]), { trace: true })
      throw new Error('expected throw')
    } catch (e) {
      expect(e).toBeInstanceOf(b.DecodeError)
      expect((e as b.DecodeError).path).toEqual(['b'])
    }
  })

  it('honours offset in options object', () => {
    const c = b.u32()
    const buf = new Uint8Array([0, 0, 0, 0, 0, 1, 2, 3])
    expect(b.decode(c, buf, { offset: 4 })[0]).toBe(0x00010203)
    expect(b.decode(c, buf, { offset: 4, trace: true })[0]).toBe(0x00010203)
  })

  describe('debug()', () => {
    const dbg = (fn: () => unknown) => {
      try {
        fn()
        throw new Error('expected throw')
      } catch (e) {
        return (e as b.DecodeError).debug()
      }
    }

    it('includes the formatted message as the header', () => {
      const c = b.struct({ outer: b.struct({ inner: b.varint() }) })
      const out = dbg(() => b.decode(c, new Uint8Array([0x80]), { trace: true }))
      expect(out.split('\n')[0]).toBe("failed decoding 'outer.inner' at offset 0: Expected 2 bytes, got 1")
    })

    it('renders a nested tree down the failure path with the leaf marked', () => {
      const c = b.struct({ outer: b.struct({ inner: b.varint() }) })
      const out = dbg(() => b.decode(c, new Uint8Array([0x80]), { trace: true }))
      expect(out).toContain('struct\n└─ .outer: struct\n  └─ .inner: <dyn>  ← failed')
    })

    it('renders index segments for list/array/tuple/set/map', () => {
      // Sized child (struct of u32) — path stops at the element, but `.s` drilling
      // walks the struct's fields to point at the one that crossed the buffer end.
      const lst = b.list(b.struct({ id: b.u32() }))
      const lo = dbg(() => b.decode(lst, b.encode(lst, [{ id: 1 }, { id: 2 }]).slice(0, 7), { trace: true }))
      expect(lo).toContain('list\n└─ [1]: struct\n  └─ .id: <4B>  ← failed')

      const tup = b.tuple(b.u8(), b.varint())
      expect(dbg(() => b.decode(tup, new Uint8Array([1, 0x80]), { trace: true }))).toContain(
        'tuple\n└─ [1]: <dyn>  ← failed',
      )

      const setc = b.set(b.u32())
      expect(dbg(() => b.decode(setc, b.encode(setc, new Set([1, 2])).slice(0, 6), { trace: true }))).toContain(
        'set\n└─ [1]: <4B>  ← failed',
      )

      const mc = b.map(b.u8(), b.u32())
      expect(dbg(() => b.decode(mc, new Uint8Array([1, 0, 0]), { trace: true }))).toContain(
        'map\n└─ [0]: <4B>  ← failed',
      )
    })

    it('drills into a dynamic child via the failing field', () => {
      // varint id makes the struct dynamic, so trace can drill through to `.id`.
      const lst = b.list(b.struct({ id: b.varint() }))
      const lo = dbg(() => b.decode(lst, b.encode(lst, [{ id: 128 }, { id: 128 }]).slice(0, 4), { trace: true }))
      expect(lo).toContain('list\n└─ [1]: struct\n  └─ .id: <dyn>  ← failed')
    })

    it('drills into a sized tagged variant via `.s`', () => {
      const c = b.tagged('kind', [
        b.struct({ kind: b.literal('a' as const), n: b.u8() }),
        b.struct({ kind: b.literal('b' as const), n: b.u32() }),
      ])
      expect(dbg(() => b.decode(c, new Uint8Array([1, 0, 0]), { trace: true }))).toContain(
        'tagged\n└─ .b: struct\n  └─ .n: <4B>  ← failed',
      )
    })

    it('descends into a dynamic tagged variant', () => {
      const c = b.tagged('kind', [
        b.struct({ kind: b.literal('a' as const), n: b.u8() }),
        b.struct({ kind: b.literal('b' as const), n: b.varint() }),
      ])
      expect(dbg(() => b.decode(c, new Uint8Array([1, 0x80]), { trace: true }))).toContain(
        'tagged\n└─ .b: struct\n  └─ .n: <dyn>  ← failed',
      )
    })

    it('shows transparent wrappers but peels them when stepping into the child', () => {
      const c = b.struct({ outer: b.framed(b.struct({ inner: b.varint() }), { length: b.u8() }) })
      expect(dbg(() => b.decode(c, new Uint8Array([1, 0x80]), { trace: true }))).toContain(
        'struct\n└─ .outer: framed\n  └─ .inner: <dyn>  ← failed',
      )
    })

    it('top-level sized scalar shows its size label below the header', () => {
      expect(dbg(() => b.decode(b.u32(), new Uint8Array(2), { trace: true }))).toBe(
        "failed decoding '' at offset 0: Expected 4 bytes, got 2\n<4B>  ← failed",
      )
    })

    it('drills through a sized struct to the field that crossed the boundary', () => {
      // s = 1 + 4 + 1 = 6; with 3 bytes available, `a` (1B) fits, `b` (4B) overruns.
      const c = b.struct({ a: b.u8(), b: b.u32(), c: b.u8() })
      const out = dbg(() => b.decode(c, new Uint8Array(3), { trace: true }))
      expect(out).toContain('struct\n└─ .b: <4B>  ← failed')
    })

    it('recurses through nested sized structs to the innermost overrun', () => {
      // outer.s = 1 + 8 = 9; with 4 bytes the u8 (1B) fits, leaving 3 for the nested
      // struct — not enough for its first u32, so drill points at `.b.x`.
      const c = b.struct({ a: b.u8(), b: b.struct({ x: b.u32(), y: b.u32() }) })
      const out = dbg(() => b.decode(c, new Uint8Array(4), { trace: true }))
      expect(out).toContain('struct\n└─ .b: struct\n  └─ .x: <4B>  ← failed')
    })

    it('drills a sized array to the element index that overran', () => {
      const c = b.array(b.u32(), 4) // s = 16
      const out = dbg(() => b.decode(c, new Uint8Array(9), { trace: true }))
      expect(out).toContain('array\n└─ [2]: <4B>  ← failed')
    })

    it('peels padded/framed wrappers when drilling', () => {
      const c = b.padded(b.struct({ a: b.u8(), b: b.u32() }), 5)
      const out = dbg(() => b.decode(c, new Uint8Array(2), { trace: true }))
      expect(out).toContain('padded\n└─ .b: <4B>  ← failed')
    })

    it('stops drilling once it hits a dynamic field (cannot infer further)', () => {
      // Outer is wrapped in `padded` to keep it sized so its pre-check fires; the inner
      // struct's first field is a varint — drilling bails out before it can blame anything.
      const c = b.padded(b.struct({ first: b.varint(), c: b.u32() }), 6)
      const out = dbg(() => b.decode(c, new Uint8Array(0), { trace: true }))
      expect(out).toContain('padded  ← failed')
      expect(out).not.toContain('└─')
    })
  })
})
