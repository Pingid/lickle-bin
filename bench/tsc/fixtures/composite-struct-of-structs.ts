import * as b from '../../../src/index.js'

const inner_N_ = b.struct({ a: b.u32(), b: b.u32(), c: b.utf8(), d: b.bool() })
const c_N_ = b.struct({
  a: inner_N_,
  b: inner_N_,
  c: inner_N_,
  d: inner_N_,
  e: inner_N_,
  f: inner_N_,
  g: inner_N_,
  h: inner_N_,
  i: inner_N_,
  j: inner_N_,
  k: inner_N_,
  l: inner_N_,
  m: inner_N_,
  n: inner_N_,
  o: inner_N_,
  p: inner_N_,
})
type D_N_ = b.Codec.Decoded<typeof c_N_>
const v_N_: D_N_ = null as any
void v_N_
