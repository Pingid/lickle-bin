# @lickle/bin

Binary codecs for JavaScript. Define a schema, encode/decode `Uint8Array`.

[![Build Status](https://img.shields.io/github/actions/workflow/status/Pingid/lickle-bin/test.yml?branch=main&style=flat&colorA=000000&colorB=000000)](https://github.com/Pingid/lickle-bin/actions?query=workflow:Test)
[![Build Size](https://img.shields.io/bundlephobia/minzip/@lickle/bin?label=bundle%20size&style=flat&colorA=000000&colorB=000000)](https://bundlephobia.com/result?p=@lickle/bin)
[![Version](https://img.shields.io/npm/v/@lickle/bin?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/@lickle/bin)
[![Downloads](https://img.shields.io/npm/dt/@lickle/bin.svg?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/@lickle/bin)

## Install

```bash
npm install @lickle/bin
```

## Encode / decode

```ts
import * as b from '@lickle/bin'

const User = b.struct({
  id: b.uint32(),
  name: b.utf8(),
  active: b.bool(),
})

const bytes = b.encode(User, { id: 1, name: 'ada', active: true })
const [user, pos] = b.decode(User, bytes)
```

Infer types:

```ts
type User = b.Decoded<typeof User>
```

## Primitives

```ts
b.bool()
b.uint8()    b.int8()
b.uint16()   b.int16()    // pass `true` for little-endian
b.uint32()   b.int32()
b.float32()  b.float64()
b.bigUint64() b.bigInt64()
b.varint()                // LEB128, 1–5 bytes
b.utf8()                  // length-prefixed
b.utf8({ sized: 20 })     // fixed-width, null-padded
b.bytes()                 // length-prefixed Uint8Array
b.bytes({ sized: 16 })    // fixed-width Uint8Array
b.literal('v1' as const)  // zero-byte constant
```

## Composites

```ts
b.struct({ x: b.uint8(), y: b.uint8() })

b.tuple(b.uint8(), b.utf8())

b.array(4, b.uint16()) // fixed-length
b.list(b.utf8()) // dynamic, varint length
b.list(b.utf8(), { length: b.uint8() })

b.map(b.utf8(), b.uint32()) // Map<K, V>
b.set(b.uint16()) // Set<T>

b.optional(b.utf8()) // value | undefined
b.nullable(b.utf8()) // value | null
```

Tagged unions (discriminated by a struct field):

```ts
const Msg = b.tagged('type', [
  b.struct({ type: b.literal('text' as const), body: b.utf8() }),
  b.struct({ type: b.literal('img' as const), url: b.utf8(), w: b.uint16() }),
])
```

Recursive schemas:

```ts
type Tree = { v: number; c: Tree[] }
const Tree: b.Codec<Tree> = b.lazy(() =>
  b.struct({
    v: b.uint32(),
    c: b.list(Tree),
  }),
)
```

## Transformations

```ts
b.imap(
  b.uint32(),
  (n) => new Date(n * 1000),
  (d) => d.getTime() / 1000,
)
b.fallback(b.uint8(), 0) // returns default if decode throws
b.json<{ a: number }>() // utf8 + JSON.parse/stringify
```

## Lens — random access without full decode

```ts
const L = b.lens(User)
const buf = b.encode(User, { id: 1, name: 'ada', active: true })

L.id.read(buf) // 1
L.active.write(buf, false)
L.read(buf) // { id: 1, name: 'ada', active: false }
```

Arrays and lists:

```ts
const Pts = b.array(8, b.struct({ x: b.uint8(), y: b.uint8() }))
const LP = b.lens(Pts)
LP.at(3).x.read(buf)
LP.at(3).x.write(buf, 42)

const Names = b.list(b.utf8())
const bound = b.lens(Names).bind(buf)
bound.at(0)
bound.toArray()
```

## Streams

Length-prefixed framing over `ReadableStream` / `AsyncIterable`:

```ts
const ts = new TransformStream<Uint8Array, Uint8Array>()

const f = b.frame(User, ts.writable)
await f.write({ id: 1, name: 'ada', active: true })
await f.write({ id: 2, name: 'bob', active: false })
await f.close()

for await (const u of b.unframe(User, ts.readable)) {
  console.log(u)
}
```

Single-value bridge to a byte source/sink:

```ts
const value = await b.decodeFrom(User, response.body!)
await b.encodeTo(User, value, writable)
```

## Reader / writer

```ts
const w = b.writer()
b.write(w, b.uint8(), 7)
b.write(w, b.utf8(), 'hi')
const bytes = w.flush()

const r = b.reader(bytes)
const [n, s] = b.read(r, b.uint8(), b.utf8())
```

Bounds-checking modes:

```ts
b.reader(bytes, { trust: true }) // skip bounds checks
b.reader(bytes, { trace: true }) // throw DecodeError with path + offset
```

## License

MIT © [Dan Beaven](https://github.com/Pingid)
