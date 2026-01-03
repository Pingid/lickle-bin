import { codec, JitReader, JitWriter, Reader, RuntimeCursor, Writer } from '../../types.js'
import { SCRATCH_VIEW, SCRATCH_BUF } from '../helpers/index.js'
import { stmt, ref, unique } from '../../jit/index.js'

export const F16_S = 2

export const f16_web_reader =
  (le?: boolean): Reader<number, RuntimeCursor> =>
  () => {
    return (c) => {
      SCRATCH_BUF[0] = c.buf[c.pos]!
      SCRATCH_BUF[1] = c.buf[c.pos + 1]!
      const v = SCRATCH_VIEW.getFloat16(0, le)
      c.pos += F16_S
      return v
    }
  }

export const f16_web_writer =
  (le?: boolean): Writer<number, RuntimeCursor> =>
  () => {
    return (c, v) => {
      SCRATCH_VIEW.setFloat16(0, v, le)
      c.buf[c.pos] = SCRATCH_BUF[0]!
      c.buf[c.pos + 1] = SCRATCH_BUF[1]!
      c.pos += F16_S
    }
  }

export const f16_web_jit_reader =
  (le?: boolean): JitReader =>
  () =>
    function* f16jwr(c) {
      const sv = yield* ref(SCRATCH_VIEW)
      const sb = yield* ref(SCRATCH_BUF)
      const v = yield* unique('v')
      yield* stmt`${sb}[0] = ${c.buf}[${c.offset()}]`
      yield* stmt`${sb}[1] = ${c.buf}[${c.offset(1)}]`
      yield* stmt`${v} = ${sv}.getFloat16(0, ${le ? 'true' : 'false'})`
      c.advance(F16_S)
      return v
    }

export const f16_web_jit_writer =
  (le?: boolean): JitWriter =>
  () =>
    function* f16jww(c, v) {
      const sv = yield* ref(SCRATCH_VIEW)
      const sb = yield* ref(SCRATCH_BUF)
      yield* stmt`${sv}.setFloat16(0, ${v}, ${le ? 'true' : 'false'})`
      yield* stmt`${c.buf}[${c.offset()}] = ${sb}[0]`
      yield* stmt`${c.buf}[${c.offset(1)}] = ${sb}[1]`
      c.advance(F16_S)
    }

export const f16_node_reader = f16_web_reader
export const f16_node_writer = f16_web_writer

export const f16_node_jit_reader = f16_web_jit_reader
export const f16_node_jit_writer = f16_web_jit_writer

export const f16_node = (le?: boolean) =>
  codec({
    name: 'f16',
    size: F16_S,
    nr: f16_node_reader(le),
    nw: f16_node_writer(le),
    jnr: f16_node_jit_reader(le),
    jnw: f16_node_jit_writer(le),
  })

export const f16_node_jit = (le?: boolean) =>
  codec({ name: 'f16', size: F16_S, jnr: f16_node_jit_reader(le), jnw: f16_node_jit_writer(le) })

export const f16_node_runtime = (le?: boolean) =>
  codec({ name: 'f16', size: F16_S, nr: f16_node_reader(le), nw: f16_node_writer(le) })

export const f16_web = (le?: boolean) =>
  codec({
    name: 'f16',
    size: F16_S,
    wr: f16_web_reader(le),
    ww: f16_web_writer(le),
    jwr: f16_web_jit_reader(le),
    jww: f16_web_jit_writer(le),
  })

export const f16_web_runtime = (le?: boolean) =>
  codec({ name: 'f16', size: F16_S, wr: f16_web_reader(le), ww: f16_web_writer(le) })

export const f16_web_jit = (le?: boolean) =>
  codec({ name: 'f16', size: F16_S, jwr: f16_web_jit_reader(le), jww: f16_web_jit_writer(le) })

export const f16 = (le?: boolean) =>
  codec({
    name: 'f16',
    size: F16_S,
    nr: f16_node_reader(le),
    nw: f16_node_writer(le),
    wr: f16_web_reader(le),
    ww: f16_web_writer(le),
    jnr: f16_node_jit_reader(le),
    jnw: f16_node_jit_writer(le),
    jwr: f16_web_jit_reader(le),
    jww: f16_web_jit_writer(le),
  })
