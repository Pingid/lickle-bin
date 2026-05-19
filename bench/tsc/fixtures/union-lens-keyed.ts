import * as b from '../../../src/index.js'

const u_N_ = b.union.fixed({
  a: b.u8(),
  b: b.u16(),
  c: b.u32(),
  d: b.f64(),
  e: b.array(b.u32(), 4),
  f: b.struct({ x: b.u8(), y: b.u8() }),
  g: b.array(b.u8(), 8),
  h: b.struct({ p: b.u32(), q: b.u16() }),
})
const L_N_ = b.lens(u_N_)
void L_N_
