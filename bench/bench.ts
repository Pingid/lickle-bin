import { run, bench, group } from 'mitata'

import { randomString } from '../dev/index.js'
import * as Runtime from '../src/runtime/index.js'
import * as Jit from '../src/jitt/index.js'
import * as c from '../src/schema/index.js'
import { composeEncoder, composeDecoder, BackendFamily, DecoderOptions, EncoderOptions, Schema } from '../src/index.js'

// Helper functions to mimic the previous API for benchmarks
const createEncoder = <S extends Schema<any>>(schema: S, family: BackendFamily, opts?: EncoderOptions) => {
  const encoder = composeEncoder(schema, family, opts)
  return (val: S['$infer']) => {
    const size = encoder.measure(val)
    const buf = new Uint8Array(size)
    encoder.encode(val, buf, 0)
    return buf
  }
}

const createDecoder = <S extends Schema<any>>(schema: S, family: BackendFamily, opts?: DecoderOptions) => {
  const decoder = composeDecoder(schema, family, opts)
  return (val: Uint8Array) => {
    return decoder.decode(val) as S['$infer']
  }
}

// 1. Define a realistic schema
const UserSchema = c.struct({
  id: c.u32(),
  username: c.str(),
  email: c.str(),
  bio: c.str(),
  age: c.u8(),
  isActive: c.bool(),
  roles: c.list(c.str()),
  scores: c.list(c.u16()),
  meta: c.struct({
    created: c.f64(),
    loginCount: c.u32(),
  }),
})

// 2. Create the data object
const DATA: (typeof UserSchema)['$infer'] = {
  id: 123456,
  username: 'super_developer_2024',
  email: 'dev@example.com',
  bio: randomString(1024 * 1024, 1),
  age: 28,
  isActive: true,
  roles: ['admin', 'editor', 'contributor'],
  scores: [100, 2550, 300, 42],
  meta: {
    created: Date.now(),
    loginCount: 4200,
  },
}

const decoderOpts = {
  boundsCheck: true,
  // maxStringLength: Infinity, // Important: Disables the 'if > max' check
  // maxListLength: Infinity, // Important: Disables the 'if > max' check
}
const encoderOpts = {
  boundsCheck: true,
  strictRange: true,
  // initialBufferSize: 111,
}

// 3. Prepare buffers for decode tests
const JSON_ENCODED = JSON.stringify(DATA)
const encodeRuntime = createEncoder(UserSchema, Runtime.runtime)
const BINARY_ENCODED = encodeRuntime(DATA)

const runtimeEncode = createEncoder(UserSchema, Runtime.runtime, encoderOpts)
const runtimeDecode = createDecoder(UserSchema, Runtime.runtime, decoderOpts)
const jitEncode = createEncoder(UserSchema, Jit.jitt, encoderOpts)
const jitDecode = createDecoder(UserSchema, Jit.jitt, decoderOpts)

// 4. Run Benchmarks
group('Encode (Serialization)', () => {
  bench('JSON.stringify', () => JSON.stringify(DATA)).baseline()
  bench('Runtime Encode', () => runtimeEncode(DATA))
  bench('JIT Encode', () => jitEncode(DATA))
})

group('Decode (Deserialization)', () => {
  bench('JSON.parse', () => JSON.parse(JSON_ENCODED)).baseline()
  bench('Runtime Decode', () => runtimeDecode(BINARY_ENCODED))
  bench('JIT Decode', () => jitDecode(BINARY_ENCODED))
})

const format =
  process.env['BENCH_FORMAT'] === 'json'
    ? { json: { samples: false, debug: false } }
    : (process.env['BENCH_FORMAT'] as any)

await run({ format })
