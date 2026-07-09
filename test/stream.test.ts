import { describe, it, expect } from 'vitest'
import * as b from '../src/index.js'

// Helpers ----------------------------------------------------------------

async function* fromChunks(chunks: Uint8Array[]): AsyncIterable<Uint8Array> {
  for (const c of chunks) yield c
}

const collect = async (rs: ReadableStream<Uint8Array>): Promise<Uint8Array> => {
  const chunks: Uint8Array[] = []
  for await (const c of rs as any as AsyncIterable<Uint8Array>) chunks.push(c)
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.length
  }
  return buf
}

const splitEvery = (buf: Uint8Array, n: number): Uint8Array[] => {
  const out: Uint8Array[] = []
  for (let i = 0; i < buf.length; i += n) out.push(buf.subarray(i, Math.min(i + n, buf.length)))
  return out
}

// Tests ------------------------------------------------------------------

describe('stream: frame + unframe round-trip', () => {
  it('u16 records via TransformStream', async () => {
    const codec = b.u16()
    const ts = new TransformStream<Uint8Array, Uint8Array>()
    const writer = (async () => {
      const f = b.stream.frame(codec, ts.writable)
      await f.write(0x1234)
      await f.write(0x5678)
      await f.write(0xabcd)
      await f.close()
    })()
    const recs: number[] = []
    for await (const v of b.stream.unframe(codec, ts.readable)) recs.push(v)
    await writer
    expect(recs).toEqual([0x1234, 0x5678, 0xabcd])
  })

  it('struct records via TransformStream', async () => {
    const codec = b.struct({ id: b.u8(), msg: b.utf8() })
    const ts = new TransformStream<Uint8Array, Uint8Array>()
    const writer = (async () => {
      const f = b.stream.frame(codec, ts.writable)
      await f.write({ id: 1, msg: 'hi' })
      await f.write({ id: 2, msg: 'hello' })
      await f.write({ id: 3, msg: 'world' })
      await f.close()
    })()
    const recs: any[] = []
    for await (const v of b.stream.unframe(codec, ts.readable)) recs.push(v)
    await writer
    expect(recs).toEqual([
      { id: 1, msg: 'hi' },
      { id: 2, msg: 'hello' },
      { id: 3, msg: 'world' },
    ])
  })

  it('honours custom length codec (u32)', async () => {
    const codec = b.u16()
    const ts = new TransformStream<Uint8Array, Uint8Array>()
    const writer = (async () => {
      const f = b.stream.frame(codec, ts.writable, { length: b.u32() })
      await f.write(0x1234)
      await f.write(0x5678)
      await f.close()
    })()
    const recs: number[] = []
    for await (const v of b.stream.unframe(codec, ts.readable, { length: b.u32() })) recs.push(v)
    await writer
    expect(recs).toEqual([0x1234, 0x5678])
  })
})

describe('stream: unframe edge cases', () => {
  it('yields nothing on an empty source', async () => {
    const recs: number[] = []
    for await (const v of b.stream.unframe(b.u8(), fromChunks([]))) recs.push(v)
    expect(recs).toEqual([])
  })

  it('handles chunks split arbitrarily mid-frame', async () => {
    const codec = b.u32()
    // Build the framed stream manually: [varint-len][payload]× 2
    const f1 = b.encode(codec, 0x11223344)
    const f2 = b.encode(codec, 0xaabbccdd)
    const len = b.encode(b.varint(), f1.length)
    const wire = new Uint8Array([...len, ...f1, ...len, ...f2])

    // Split into 1-byte chunks (worst case).
    const recs: number[] = []
    for await (const v of b.stream.unframe(codec, fromChunks(splitEvery(wire, 1)))) recs.push(v)
    expect(recs).toEqual([0x11223344, 0xaabbccdd])
  })

  it('handles a single chunk containing many whole frames', async () => {
    const codec = b.u8()
    const big = new Uint8Array(20)
    for (let i = 0; i < 10; i++) {
      big[2 * i] = 1 // varint length 1
      big[2 * i + 1] = i // payload
    }
    const recs: number[] = []
    for await (const v of b.stream.unframe(codec, fromChunks([big]))) recs.push(v)
    expect(recs).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('throws RangeError on a truncated payload', async () => {
    const codec = b.u32()
    // Length says 4 but only 2 bytes of payload provided.
    const wire = new Uint8Array([4, 0x11, 0x22])
    await expect(
      (async () => {
        for await (const _ of b.stream.unframe(codec, fromChunks([wire]))) void _
      })(),
    ).rejects.toThrow(RangeError)
  })

  it('respects AbortSignal', async () => {
    const codec = b.u32()
    const ac = new AbortController()

    let yielded = 0
    const source = (async function* () {
      // emit one full frame
      yield new Uint8Array([4, 0, 0, 0, 1])
      // signal abort before emitting the second
      ac.abort(new Error('test-abort'))
      // these would be the second frame, but should never be consumed
      yield new Uint8Array([4, 0, 0, 0, 2])
    })()

    const recs: number[] = []
    await expect(
      (async () => {
        for await (const v of b.stream.unframe(codec, source, { signal: ac.signal })) {
          recs.push(v)
          yielded++
        }
      })(),
    ).rejects.toThrow(/test-abort|aborted/i)

    // First frame may or may not be yielded depending on event order — both OK.
    expect(yielded).toBeLessThanOrEqual(1)
  })
})

describe('stream: decodeFrom', () => {
  it('buffers chunks and decodes a single value', async () => {
    const codec = b.struct({ a: b.u8(), b: b.utf8() })
    const buf = b.encode(codec, { a: 7, b: 'hello world' })
    const chunks = splitEvery(buf, 3)
    const v = await b.stream.decodeFrom(codec, fromChunks(chunks))
    expect(v).toEqual({ a: 7, b: 'hello world' })
  })

  it('takes a one-chunk fast path without copying', async () => {
    const codec = b.u32()
    const buf = b.encode(codec, 0xdeadbeef)
    const v = await b.stream.decodeFrom(codec, fromChunks([buf]))
    expect(v).toBe(0xdeadbeef)
  })

  it('respects AbortSignal during pulling', async () => {
    const ac = new AbortController()
    const source = (async function* () {
      yield new Uint8Array([1])
      ac.abort(new Error('cancelled'))
      yield new Uint8Array([2, 3, 4])
    })()
    await expect(b.stream.decodeFrom(b.u32(), source, { signal: ac.signal })).rejects.toThrow(/cancelled|aborted/i)
  })
})

describe('stream: encodeTo', () => {
  it('writes encoded bytes to a writable sink', async () => {
    const codec = b.struct({ a: b.u8(), b: b.utf8() })
    const value = { a: 9, b: 'streaming' }
    const ts = new TransformStream<Uint8Array, Uint8Array>()
    const writer = (async () => {
      await b.stream.encodeTo(codec, value, ts.writable)
      await ts.writable.close()
    })()
    const buf = await collect(ts.readable)
    await writer
    expect(b.decode(codec, buf)).toEqual(value)
  })

  it('round-trips with decodeFrom', async () => {
    const codec = b.list(b.u16())
    const value = [1, 2, 3, 4, 5]
    const ts = new TransformStream<Uint8Array, Uint8Array>()
    const writer = (async () => {
      await b.stream.encodeTo(codec, value, ts.writable)
      await ts.writable.close()
    })()
    const decoded = await b.stream.decodeFrom(codec, ts.readable)
    await writer
    expect(decoded).toEqual(value)
  })
})
