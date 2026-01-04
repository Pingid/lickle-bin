import { JitReader, JitWriter, Reader, RuntimeCursor, Writer } from '../../types.js'
import { SCRATCH_VIEW, SCRATCH_BUF } from '../helpers/index.js'
import { stmt, ref, unique } from '../../jit/index.js'

export const F32_S = 4

export const f32_web_reader =
  (le?: boolean): Reader<number, RuntimeCursor> =>
  () => {
    return (c) => {
      SCRATCH_BUF[0] = c.buf[c.pos]!
      SCRATCH_BUF[1] = c.buf[c.pos + 1]!
      SCRATCH_BUF[2] = c.buf[c.pos + 2]!
      SCRATCH_BUF[3] = c.buf[c.pos + 3]!
      const v = SCRATCH_VIEW.getFloat32(0, le)
      c.pos += F32_S
      return v
    }
  }

export const f32_web_writer =
  (le?: boolean): Writer<number, RuntimeCursor> =>
  () => {
    return (c, v) => {
      SCRATCH_VIEW.setFloat32(0, v, le)
      c.buf[c.pos] = SCRATCH_BUF[0]!
      c.buf[c.pos + 1] = SCRATCH_BUF[1]!
      c.buf[c.pos + 2] = SCRATCH_BUF[2]!
      c.buf[c.pos + 3] = SCRATCH_BUF[3]!
      c.pos += F32_S
    }
  }

export const f32_web_jit_reader =
  (le?: boolean): JitReader =>
  () =>
    function* f32jwr(c) {
      const sv = yield* ref(SCRATCH_VIEW)
      const sb = yield* ref(SCRATCH_BUF)
      const v = yield* unique('v')
      yield* stmt`${sb}[0] = ${c.buf}[${c.offset()}]`
      yield* stmt`${sb}[1] = ${c.buf}[${c.offset(1)}]`
      yield* stmt`${sb}[2] = ${c.buf}[${c.offset(2)}]`
      yield* stmt`${sb}[3] = ${c.buf}[${c.offset(3)}]`
      yield* stmt`${v} = ${sv}.getFloat32(0, ${le ? 'true' : 'false'})`
      c.advance(F32_S)
      return v
    }

export const f32_web_jit_writer =
  (le?: boolean): JitWriter =>
  () =>
    function* f32jww(c, v) {
      const sv = yield* ref(SCRATCH_VIEW)
      const sb = yield* ref(SCRATCH_BUF)
      yield* stmt`${sv}.setFloat32(0, ${v}, ${le ? 'true' : 'false'})`
      yield* stmt`${c.buf}[${c.offset()}] = ${sb}[0]`
      yield* stmt`${c.buf}[${c.offset(1)}] = ${sb}[1]`
      yield* stmt`${c.buf}[${c.offset(2)}] = ${sb}[2]`
      yield* stmt`${c.buf}[${c.offset(3)}] = ${sb}[3]`
      c.advance(F32_S)
    }

export const f32_node_reader = f32_web_reader
export const f32_node_writer = f32_web_writer

export const f32_node_jit_reader = f32_web_jit_reader
export const f32_node_jit_writer = f32_web_jit_writer
