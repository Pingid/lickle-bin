import { JitReader, JitWriter, Reader, RuntimeCursor, Writer } from '../../types.js'
import { SCRATCH_VIEW, SCRATCH_BUF } from '../helpers/index.js'
import { stmt, ref, unique } from '../../jit/index.js'

export const F64_S = 8

export const f64_web_reader =
  (le?: boolean): Reader<number, RuntimeCursor> =>
  () => {
    return (c) => {
      SCRATCH_BUF[0] = c.buf[c.pos]!
      SCRATCH_BUF[1] = c.buf[c.pos + 1]!
      SCRATCH_BUF[2] = c.buf[c.pos + 2]!
      SCRATCH_BUF[3] = c.buf[c.pos + 3]!
      SCRATCH_BUF[4] = c.buf[c.pos + 4]!
      SCRATCH_BUF[5] = c.buf[c.pos + 5]!
      SCRATCH_BUF[6] = c.buf[c.pos + 6]!
      SCRATCH_BUF[7] = c.buf[c.pos + 7]!
      const v = SCRATCH_VIEW.getFloat64(0, le)
      c.pos += F64_S
      return v
    }
  }

export const f64_web_writer =
  (le?: boolean): Writer<number, RuntimeCursor> =>
  () => {
    return (c, v) => {
      SCRATCH_VIEW.setFloat64(0, v, le)
      c.buf[c.pos] = SCRATCH_BUF[0]!
      c.buf[c.pos + 1] = SCRATCH_BUF[1]!
      c.buf[c.pos + 2] = SCRATCH_BUF[2]!
      c.buf[c.pos + 3] = SCRATCH_BUF[3]!
      c.buf[c.pos + 4] = SCRATCH_BUF[4]!
      c.buf[c.pos + 5] = SCRATCH_BUF[5]!
      c.buf[c.pos + 6] = SCRATCH_BUF[6]!
      c.buf[c.pos + 7] = SCRATCH_BUF[7]!
      c.pos += F64_S
    }
  }

export const f64_web_jit_reader =
  (le?: boolean): JitReader =>
  () =>
    function* f64jwr(c) {
      const sv = yield* ref(SCRATCH_VIEW)
      const sb = yield* ref(SCRATCH_BUF)
      const v = yield* unique('v')
      yield* stmt`${sb}[0] = ${c.buf}[${c.offset()}]`
      yield* stmt`${sb}[1] = ${c.buf}[${c.offset(1)}]`
      yield* stmt`${sb}[2] = ${c.buf}[${c.offset(2)}]`
      yield* stmt`${sb}[3] = ${c.buf}[${c.offset(3)}]`
      yield* stmt`${sb}[4] = ${c.buf}[${c.offset(4)}]`
      yield* stmt`${sb}[5] = ${c.buf}[${c.offset(5)}]`
      yield* stmt`${sb}[6] = ${c.buf}[${c.offset(6)}]`
      yield* stmt`${sb}[7] = ${c.buf}[${c.offset(7)}]`
      yield* stmt`${v} = ${sv}.getFloat64(0, ${le ? 'true' : 'false'})`
      c.advance(F64_S)
      return v
    }

export const f64_web_jit_writer =
  (le?: boolean): JitWriter =>
  () =>
    function* f64jww(c, v) {
      const sv = yield* ref(SCRATCH_VIEW)
      const sb = yield* ref(SCRATCH_BUF)
      yield* stmt`${sv}.setFloat64(0, ${v}, ${le ? 'true' : 'false'})`
      yield* stmt`${c.buf}[${c.offset()}] = ${sb}[0]`
      yield* stmt`${c.buf}[${c.offset(1)}] = ${sb}[1]`
      yield* stmt`${c.buf}[${c.offset(2)}] = ${sb}[2]`
      yield* stmt`${c.buf}[${c.offset(3)}] = ${sb}[3]`
      yield* stmt`${c.buf}[${c.offset(4)}] = ${sb}[4]`
      yield* stmt`${c.buf}[${c.offset(5)}] = ${sb}[5]`
      yield* stmt`${c.buf}[${c.offset(6)}] = ${sb}[6]`
      yield* stmt`${c.buf}[${c.offset(7)}] = ${sb}[7]`
      c.advance(F64_S)
    }

export const f64_node_reader = f64_web_reader
export const f64_node_writer = f64_web_writer

export const f64_node_jit_reader = f64_web_jit_reader
export const f64_node_jit_writer = f64_web_jit_writer
