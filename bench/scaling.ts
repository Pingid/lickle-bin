import { run, bench, group } from 'mitata'
import * as b from '../src/index.js'

// ==========================================
// Setup & Helpers
// ==========================================

const sizes = [100, 1_000, 10_000, 100_000]

// 1. Integer Array Schema
const IntArray = b.array(b.u32())
const IntArrayModel = b.compile(IntArray)

// 2. Complex Object Array Schema
const UserSchema = b.struct({
  id: b.u32(),
  username: b.str(),
  isActive: b.bool(),
  scores: b.array(b.u16()),
})
const UserArray = b.array(UserSchema)
const UserArrayModel = b.compile(UserArray)

// 3. Raw Bytes Schema (for throughput comparison)
// This effectively tests `array(u8())`
const Uint8ArraySchema = b.array(b.u8())
const Uint8ArrayModel = b.compile(Uint8ArraySchema)

const BytesSchema = b.bytes()
const BytesModel = b.compile(BytesSchema)

// Data Generators
const genInts = (n: number) => new Array(n).fill(0).map((_, i) => i)
const genUsers = (n: number) =>
  new Array(n).fill(0).map((_, i) => ({ id: i, username: `user_${i}`, isActive: i % 2 === 0, scores: [10, 20, 30] }))
const genBytes = (n: number) => new Uint8Array(n).fill(1)

// ==========================================
// Benchmarks
// ==========================================

// --- Scenario 1: Scaling Array of Integers ---
// Tests the overhead of the read/write loop vs raw data size.
group('Scaling: Array<Uint32>', () => {
  for (const size of sizes) {
    const data = genInts(size)
    const encoded = IntArrayModel.encode(data)

    bench(`Encode [${size} items]`, () => IntArrayModel.encode(data))
    bench(`Decode [${size} items]`, () => IntArrayModel.decode(encoded))
  }
})

// --- Scenario 2: Scaling Array of Objects ---
// Tests object allocation garbage collection pressure and nested encoding.
group('Scaling: Array<Struct>', () => {
  // We limit the size slightly lower for complex objects to keep bench runtimes sane
  const objectSizes = [100, 1_000, 10_000]

  for (const size of objectSizes) {
    const data = genUsers(size)
    const encoded = UserArrayModel.encode(data)
    bench(`Encode [${size} objs]`, () => UserArrayModel.encode(data))
    bench(`Decode [${size} objs]`, () => UserArrayModel.decode(encoded))
  }
})

// --- Scenario 3: Optimization Check (Bytes vs Array<Uint8>) ---
// This highlights why the `bytes` codec (memcpy) is O(1) overhead vs O(N) loop overhead.
group('Optimization: 50kb Buffer', () => {
  const size = 50_000
  const data = genBytes(size)
  const dataAsArray = Array.from(data) // Convert to standard JS array for the array codec

  // unoptimized array(uint8()) codec
  const encodedArray = Uint8ArrayModel.encode(dataAsArray)
  const encodedBytes = BytesModel.encode(data)

  bench('Encode: b.array(b.u8()) (Slow)', () => Uint8ArrayModel.encode(dataAsArray))
  bench('Decode: b.array(b.u8()) (Slow)', () => Uint8ArrayModel.decode(encodedArray))

  bench('Encode: b.bytes() (Fast)', () => BytesModel.encode(data))
  bench('Decode: b.bytes() (Fast)', () => BytesModel.decode(encodedBytes))

  // Baseline: Native Copy
  // This represents what a specialized `bytes` codec could achieve
  bench('Encode: Native Copy (Baseline)', () => {
    const buf = new Uint8Array(size)
    buf.set(data)
    return buf
  })
})

const format =
  process.env['BENCH_FORMAT'] === 'json'
    ? { json: { samples: false, debug: false } }
    : (process.env['BENCH_FORMAT'] as any)

await run({ format })
