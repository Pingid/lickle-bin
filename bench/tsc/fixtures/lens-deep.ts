import * as b from '../../../src/index.js'

const c_N_ = b.struct({
  a: b.struct({
    b: b.struct({
      c: b.struct({
        d: b.struct({
          e: b.struct({
            f: b.struct({
              g: b.struct({ h: b.u32() }),
            }),
          }),
        }),
      }),
    }),
  }),
})
const L_N_ = b.lens(c_N_)
void L_N_.a.b.c.d.e.f.g.h.$read
