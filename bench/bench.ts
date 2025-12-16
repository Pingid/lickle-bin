import { run, bench, group } from 'mitata'

import { randomString } from '../dev/index.js'
import { t, TypeOf } from '../src/index.js'

// 1. Define a realistic schema
const UserSchema = t.struct({
  id: t.u32(),
  username: t.str(),
  email: t.str(),
  bio: t.str(),
  age: t.u8(),
  isActive: t.bool(),
  roles: t.list(t.str()),
  scores: t.list(t.u16()),
  meta: t.struct({
    created: t.f64(),
    loginCount: t.u32(),
  }),
})

// 2. Create the data object
const DATA: TypeOf<typeof UserSchema> = {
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

// 3. Prepare buffers for decode tests
const JSON_ENCODED = JSON.stringify(DATA)
const runtimeModel = t.compile(UserSchema, { mode: 'runtime', target: 'web' })
const jitModel = t.compile(UserSchema, { mode: 'jit', target: 'web' })
const BINARY_ENCODED = runtimeModel.encode(DATA)

// 4. Run Benchmarks
group('Encode (Serialization)', () => {
  bench('JSON.stringify', () => JSON.stringify(DATA)).baseline()
  bench('Runtime Encode', () => runtimeModel.encode(DATA))
  bench('JIT Encode', () => jitModel.encode(DATA))
})

group('Decode (Deserialization)', () => {
  bench('JSON.parse', () => JSON.parse(JSON_ENCODED)).baseline()
  bench('Runtime Decode', () => runtimeModel.decode(BINARY_ENCODED))
  bench('JIT Decode', () => jitModel.decode(BINARY_ENCODED))
})

const format =
  process.env['BENCH_FORMAT'] === 'json'
    ? { json: { samples: false, debug: false } }
    : (process.env['BENCH_FORMAT'] as any)

await run({ format })
