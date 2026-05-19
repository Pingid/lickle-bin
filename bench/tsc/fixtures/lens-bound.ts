import * as b from '../../../src/index.js'

const c_N_ = b.struct({
  a: b.tuple(b.u8(), b.u32(), b.utf8()),
  b: b.list(b.struct({ x: b.u8(), y: b.u16() })),
  c: b.array(b.u32(), 8),
  d: b.struct({ p: b.u8(), q: b.struct({ r: b.u32() }) }),
})
declare const buf_N_: Uint8Array
const B_N_: b.BoundLens<typeof c_N_> = b.lens(c_N_).bind(buf_N_)
void B_N_.a
void B_N_.b
void B_N_.c
void B_N_.d
