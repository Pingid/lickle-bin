import * as b from '../../../src/index.js'

type T_N_ = { v: number; ch: T_N_[] }
const t_N_: b.Lazy<T_N_, T_N_> = b.lazy(() => b.struct({ v: b.u32(), ch: b.list(t_N_) }))
const L_N_ = b.lens(t_N_)
void L_N_
