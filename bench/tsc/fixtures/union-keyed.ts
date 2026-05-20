import * as b from '../../../src/index.js'

const u_N_ = b.union({
  a: b.u8(),
  b: b.u16(),
  c: b.u32(),
  d: b.f64(),
  e: b.utf8(),
  f: b.bool(),
  g: b.list(b.u8()),
  h: b.list(b.utf8()),
  i: b.struct({ x: b.u8() }),
  j: b.struct({ y: b.u16(), z: b.u32() }),
  k: b.tuple(b.u8(), b.utf8()),
  l: b.map(b.u8(), b.utf8()),
  m: b.list(b.struct({ p: b.u8(), q: b.u32() })),
  n: b.array(b.u32(), 4),
  o: b.set(b.utf8()),
  p: b.framed(b.utf8()),
})
type D_N_ = b.codec.Decoded<typeof u_N_>
type E_N_ = b.codec.Encodable<typeof u_N_>
const d_N_: D_N_ = null as any
const e_N_: E_N_ = null as any
void d_N_
void e_N_
