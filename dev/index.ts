import * as fc from 'fast-check'
import { Random } from 'fast-check'
import prand from 'pure-rand'

// =========================================
// 1. Define Fast-Check Generators (Arbitraries)
// =========================================

// Helper to simulate F16 precision loss so we can test for strict equality
const toF16 = (n: number) => {
  if (!Number.isFinite(n)) return n
  const view = new DataView(new ArrayBuffer(2))
  try {
    view.setFloat16(0, n, true)
    return view.getFloat16(0, true)
  } catch (e) {
    return n // Fallback if environment doesn't support Float16
  }
}

// Helper to ensure we compare plain Uint8Arrays, as Buffer vs Uint8Array can cause equality failures
const toPlain = (val: any): any => {
  if (val instanceof Uint8Array) {
    // Convert Buffer (or any Uint8Array subclass) to a plain Uint8Array
    const plain = new Uint8Array(val.byteLength)
    plain.set(val)
    return plain
  }
  if (Array.isArray(val)) {
    return val.map(toPlain)
  }
  if (val && typeof val === 'object' && val !== null) {
    const out: any = {}
    for (const k in val) {
      out[k] = toPlain(val[k])
    }
    return out
  }
  return val
}

export const arb = {
  u8: () => fc.integer({ min: 0, max: 255 }),
  u16: () => fc.integer({ min: 0, max: 65535 }),
  u32: () => fc.integer({ min: 0, max: 4294967295 }),

  i8: () => fc.integer({ min: -128, max: 127 }),
  i16: () => fc.integer({ min: -32768, max: 32767 }),
  i32: () => fc.integer({ min: -2147483648, max: 2147483647 }),

  // Standard floats
  f32: () => fc.float(),
  f64: () => fc.double(),
  // F16 with simulated precision loss
  f16: () => fc.float().map(toF16),

  // BigInts
  u64: () => fc.bigInt({ min: 0n, max: 0xffffffffffffffffn }),
  i64: () => fc.bigInt({ min: -0x8000000000000000n, max: 0x7fffffffffffffffn }),

  // VarInt (must be non-negative based on implementation)
  varint: () => fc.nat(Number.MAX_SAFE_INTEGER),

  // Strings & Bytes
  bool: () => fc.boolean(),
  str: (o: fc.StringConstraints) => fc.string({ unit: 'grapheme', ...o }),
  bytes: (o: fc.IntArrayConstraints) => fc.uint8Array(o).map(toPlain), // Ensure input is plain Uint8Array

  //   struct: (o: fc.RecordConstraints) => fc.record(o),
}

const seed = 1
const biasFactor = 1
const random = new Random(prand.congruential32(seed))
export const generate = <T>(c: fc.Arbitrary<T>) => c.generate(random, biasFactor).value
