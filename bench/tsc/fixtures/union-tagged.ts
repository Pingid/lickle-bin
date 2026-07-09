import * as b from '../../../src/index.js'

const u_N_ = b.tagged('k', [
  b.struct({ k: b.literal('a' as const), v: b.u8() }),
  b.struct({ k: b.literal('b' as const), v: b.u16() }),
  b.struct({ k: b.literal('c' as const), v: b.u32() }),
  b.struct({ k: b.literal('d' as const), v: b.f64() }),
  b.struct({ k: b.literal('e' as const), v: b.utf8() }),
  b.struct({ k: b.literal('f' as const), v: b.bool() }),
  b.struct({ k: b.literal('g' as const), v: b.list(b.u8()) }),
  b.struct({ k: b.literal('h' as const), v: b.struct({ x: b.u32(), y: b.utf8() }) }),
  b.struct({ k: b.literal('i' as const), v: b.tuple(b.u8(), b.u16(), b.u32()) }),
  b.struct({ k: b.literal('j' as const), v: b.array(b.u32(), 4) }),
])
type D_N_ = b.Codec.Decoded<typeof u_N_>
const v_N_: D_N_ = null as any
void v_N_
