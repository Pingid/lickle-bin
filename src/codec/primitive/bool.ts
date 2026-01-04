import { Reader, Writer, JitReader, JitWriter, RuntimeCursor } from '../../types.js'
import { stmt, unique } from '../../jit/index.js'

export const BOOL_S = 1

export const bool_web_reader: Reader<boolean, RuntimeCursor> = () => (c) => {
  const v = c.buf[c.pos] !== 0
  c.pos += 1
  return v
}

export const bool_web_writer: Writer<boolean, RuntimeCursor> = () => (c, val) => {
  c.buf[c.pos] = val ? 1 : 0
  c.pos += 1
}

export const bool_web_jit_reader: JitReader = () =>
  function* booljwr(c) {
    const v = yield* unique('v')
    yield* stmt`${v} = ${c.buf}[${c.offset()}] !== 0`
    c.advance(1)
    return v
  }

export const bool_web_jit_writer: JitWriter = () =>
  function* booljww(c, v) {
    yield* stmt`${c.buf}[${c.offset()}] = ${v} ? 1 : 0`
    c.advance(1)
  }

export const bool_node_reader = bool_web_reader
export const bool_node_writer = bool_web_writer

export const bool_node_jit_reader = bool_web_jit_reader
export const bool_node_jit_writer = bool_web_jit_writer
