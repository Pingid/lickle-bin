# @lickle/bin

A tiny utility for defining binary data schemas and encoding/decoding JavaScript values to and from `Uint8Array`. Compiles each schema into specialized read, write, and size functions at runtime via `new Function`, with an interpreted fallback for environments that disallow it.

[![Build Status](https://img.shields.io/github/actions/workflow/status/Pingid/lickle-bin/test.yml?branch=main&style=flat&colorA=000000&colorB=000000)](https://github.com/Pingid/lickle-bin/actions?query=workflow:Test)
[![Build Size](https://img.shields.io/bundlephobia/minzip/@lickle/bin?label=bundle%20size&style=flat&colorA=000000&colorB=000000)](https://bundlephobia.com/result?p=@lickle/bin)
[![Version](https://img.shields.io/npm/v/@lickle/bin?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/@lickle/bin)
[![Downloads](https://img.shields.io/npm/dt/@lickle/bin.svg?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/@lickle/bin)

## Install

```bash
npm install @lickle/bin
```

## Quick start

```ts
import * as t from '@lickle/bin'

const User = t.struct({
  id: t.u32(),
  active: t.bool(),
  name: t.str(),
  scores: t.list(t.f32()),
})

const model = t.compile(User)

const buf = model.encode({
  id: 42,
  active: true,
  name: 'Alice',
  scores: [9.5, 8.75],
})

const user = model.decode(buf)
// { id: 42, active: true, name: 'Alice', scores: [9.5, 8.75] }
```

`compile` returns a `Model<T>`:

```ts
type Model<T> = {
  measure: (value: T) => number
  encode: (value: T, buffer?: Uint8Array, offset?: number) => Uint8Array
  decode: (buffer: Uint8Array, offset?: number) => T
}
```

`encode` allocates a `Uint8Array` of the right size when no buffer is supplied. Pass an existing buffer (and optional offset) to write into pre-allocated memory.

## Built-in codecs

| Codec                          | Encodes              | Notes                                                              |
| ------------------------------ | -------------------- | ------------------------------------------------------------------ |
| `t.bool()`                     | `boolean`            | 1 byte (0/1)                                                       |
| `t.i8()` / `t.u8()`            | `number`             | 1 byte                                                             |
| `t.i16(le?)` / `t.u16(le?)`    | `number`             | 2 bytes; `le=true` for little-endian (default big-endian)          |
| `t.i32(le?)` / `t.u32(le?)`    | `number`             | 4 bytes                                                            |
| `t.i64(le?)` / `t.u64(le?)`    | `bigint`             | 8 bytes                                                            |
| `t.f16(le?)`                   | `number`             | 2 bytes (IEEE 754 half-precision; needs `DataView.setFloat16`)     |
| `t.f32(le?)` / `t.f64(le?)`    | `number`             | 4 / 8 bytes                                                        |
| `t.uint()`                     | `number`             | LEB128 varint, non-negative                                        |
| `t.str(opts?)`                 | `string`             | UTF-8; default length prefix is `uint`. Pass `{ length }` to override |
| `t.bytes()`                    | `Uint8Array`         | Length-prefixed                                                    |
| `t.list(inner, opts?)`         | `Array<T>`           | Length-prefixed; pass `{ length }` to override prefix codec        |
| `t.tuple([a, b, ...])`         | `[A, B, ...]`        | Fixed-arity, heterogeneous                                         |
| `t.struct({ k: codec, ... })`  | `{ k: T, ... }`      | Field order matches insertion order                                |

## Example: nested schema

```ts
const Message = t.struct({
  senderId: t.u32(),
  content: t.str(),
})

const Chat = t.struct({
  id: t.u32(),
  messages: t.list(Message),
})

const model = t.compile(Chat)
```

## Custom length prefixes

`str` and `list` length-prefix their content with `uint` (varint) by default. Pass any number codec via `length` to change that:

```ts
const tags = t.list(t.str(), { length: t.u32() })   // 4-byte fixed-width prefix
const ascii = t.str({ length: t.u8() })             // 1-byte prefix; up to 255 bytes
```

## Type inference

```ts
type User = t.TypeOf<typeof User>
// { id: number; active: boolean; name: string; scores: number[] }
```

## Compile options

```ts
t.compile(schema, {
  mode: 'jit',           // 'jit' (default) compiles a specialized function via new Function;
                         // 'runtime' uses an interpreter (use this in CSP-restricted environments).
  target: 'node',        // 'node' uses Buffer when available; 'web' uses DataView only.
                         // Defaults to 'node' if Buffer exists, else 'web'.
  strictRange: false,    // true: writing 300 to a u8 throws; false: silently wraps to 44.
  maxListLength: 1_000_000,        // refuses to allocate lists larger than this on decode.
  maxBytesLength: 10 * 1024 ** 3,  // same for str/bytes byte length.
  debug: false,          // wraps each field/index access so errors carry a `.users[4].age` path.
                         // Significant performance cost; off by default.
})
```

## Errors

Decode/encode errors throw `BinError` with a `.code` (`'EOF' | 'OVERFLOW'`) and, when `debug: true`, a `.path` array pointing at the offending field.

## License

MIT &copy; [Dan Beaven](https://github.com/Pingid)
