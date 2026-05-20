import * as b from '../../../src/index.js'

const c_N_ = b.struct({
  a: b.tuple(b.u8(), b.list(b.struct({ x: b.utf8(), y: b.u32() }))),
  b: b.framed(b.map(b.utf8(), b.list(b.struct({ k: b.u8(), v: b.f64() })))),
  c: b.array(b.struct({ p: b.u8(), q: b.struct({ r: b.u16(), s: b.u32() }) }), 10),
  d: b.framed(b.set(b.struct({ k: b.utf8(), v: b.u32() }))),
  e: b.list(b.tuple(b.utf8(), b.list(b.u32()), b.struct({ z: b.u16() }))),
})
type D_N_ = b.codec.Decoded<typeof c_N_>
const v_N_: D_N_ = null as any
void v_N_
