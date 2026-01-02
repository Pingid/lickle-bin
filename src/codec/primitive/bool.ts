import { Reader, Writer, JitReader, JitWriter, RuntimeCursor } from '../../types.js'
import { stmt, unique } from '../../jit/index.js'

export const BOOL_S = 1

export const boolwr: Reader<boolean, RuntimeCursor> = () => (c) => {
  const v = c.buf[c.pos] !== 0
  c.pos += 1
  return v
}

export const boolww: Writer<boolean, RuntimeCursor> = () => (c, val) => {
  c.buf[c.pos] = val ? 1 : 0
  c.pos += 1
}

export const booljwr: JitReader = () =>
  function* booljwr(c) {
    const v = yield* unique('v')
    yield* stmt`${v} = ${c.buf}[${c.offset()}] !== 0`
    c.advance(1)
    return v
  }

export const booljww: JitWriter = () =>
  function* booljww(c, v) {
    yield* stmt`${c.buf}[${c.offset()}] = ${v} ? 1 : 0`
    c.advance(1)
  }

export const boolnr = boolwr
export const boolnw = boolww

export const booljnr = booljwr
export const booljnw = booljww
