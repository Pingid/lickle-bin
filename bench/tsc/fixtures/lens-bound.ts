import * as b from '../../../src/index.js'

const c_N_ = b.struct({
  a: b.tuple(b.u8(), b.u32(), b.utf8()),
  b: b.list(b.struct({ x: b.u8(), y: b.u16() })),
  c: b.array(b.u32(), 8),
  d: b.struct({ p: b.u8(), q: b.struct({ r: b.u32() }) }),
  unions: b.struct({
    a: b.tagged('tag', [b.struct({ tag: b.literal('a'), a: b.u8() }), b.struct({ tag: b.literal('b'), b: b.u16() })]),
    b: b.keyed({ a: b.u8(), b: b.u16() }),
    c: b.tagged.fixed('tag', [
      b.struct({ tag: b.literal('a'), a: b.u8() }),
      b.struct({ tag: b.literal('b'), b: b.u16() }),
    ]),
    d: b.keyed.fixed({ a: b.u8(), b: b.u16() }),
  }),
})
declare const buf_N_: Uint8Array
const B_N_: b.lens.Bound<typeof c_N_> = b.lens(c_N_).bind(buf_N_)
void B_N_.a
void B_N_.b
void B_N_.c
void B_N_.d
void B_N_.unions.c.$match({ a: () => void 0, b: () => void 0 })
void B_N_.unions.b.$match({ a: () => void 0, b: () => void 0 })
void B_N_.unions.c.$match({ a: () => void 0, b: () => void 0 })
void B_N_.unions.d.$match({ a: () => void 0, b: () => void 0 })
