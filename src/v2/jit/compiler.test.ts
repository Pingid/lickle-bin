import { it, expect } from 'vitest'
import { Kernel } from '../kernel.js'
import { Encoder, Decoder } from '../core.js'
import { compileEncoder, compileDecoder } from './compiler.js'
import { JitKernel } from '../poly.js'

// Uint32 Codec
const uint32 = <K extends Kernel>(): Encoder<K, number> & Decoder<K, number> => ({
  e: (w, v) => w.write(4 as any, (c) => c.view.setUint32(c.pos, v, true)),
  d: (r) => r.read(4 as any, (c) => c.view.getUint32(c.pos, true)),
})

// Utf8 Codec (Dynamic)
const utf8 = <K extends Kernel>(): Encoder<K, string> & Decoder<K, string> => ({
  e: (w, v) => {
    const enc = w.ops.encodeUtf8(v)
    // encodeUtf8: (v: K["Str"]) => K["Buf"]
    const len = enc.length
    // len: any
    uint32<K>().e(w, len)
    w.write(len, (c) => c.buf.set(enc, c.pos))
  },
  d: (r) => {
    const len = uint32<K>().d(r)
    const bytes = r.read(len, (c) => c.buf.subarray(c.pos, c.add(c.pos, len)))
    return r.ops.decodeUtf8(bytes)
  },
})

// --- 2. Test Compilation ---

it('should compile and run utf8 roundtrip', () => {
  const Codec = utf8<JitKernel>()

  // Compile
  const encode = compileEncoder(Codec)
  const decode = compileDecoder(Codec)

  // Execute
  const input = 'Hello JIT World'
  const buf = encode(input)
  const output = decode(buf)

  console.log('Encoded Length:', buf.length) // 4 + 15 = 19
  expect(output).toBe(input)
})
