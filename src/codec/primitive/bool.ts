import { Reader, Writer, JitReader, JitWriter, RuntimeCursor } from '../../types.js'
import { stmt, unique } from '../../jit/index.js'

export const BOOL_S = 1

export const bool_wr: Reader<boolean, RuntimeCursor> = () => (c) => {
  const v = c.buf[c.pos] !== 0
  c.pos += 1
  return v
}

export const bool_ww: Writer<boolean, RuntimeCursor> = () => (c, val) => {
  c.buf[c.pos] = val ? 1 : 0
  c.pos += 1
}

export const bool_jwr: JitReader = () =>
  function* booljwr(c) {
    const v = yield* unique('v')
    yield* stmt`${v} = ${c.buf}[${c.offset()}] !== 0`
    c.advance(1)
    return v
  }

export const bool_jww: JitWriter = () =>
  function* booljww(c, v) {
    yield* stmt`${c.buf}[${c.offset()}] = ${v} ? 1 : 0`
    c.advance(1)
  }

export const bool_nr = bool_wr
export const bool_nw = bool_ww

export const bool_jnr = bool_jwr
export const bool_jnw = bool_jww
