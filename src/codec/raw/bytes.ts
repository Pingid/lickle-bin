import {
  uint_node_reader,
  uint_node_writer,
  uint_node_jit_reader,
  uint_node_jit_writer,
  uint_web_sizer,
  uint_web_jit_sizer,
  uint_web_reader,
  uint_web_writer,
  uint_web_jit_reader,
  uint_web_jit_writer,
  uint_node_sizer,
} from '../primitive/uint.js'
import { JitReader, JitSizer, JitWriter, Reader, RuntimeCursor, Sizer, Writer } from '../../types.js'
import { const_, ref, stmt } from '../../jit/index.js'
import { ErrorCode, fail } from '../../error.js'

export const bytes_web_sizer = (): Sizer<Uint8Array, RuntimeCursor> => (o) => {
  const lenSizer = uint_web_sizer()(o)
  return (c, v) => {
    return lenSizer(c, v.length) + v.length
  }
}

export const bytes_web_jit_sizer = (): JitSizer => (o) => {
  const lenSizer = uint_web_jit_sizer()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${v}.length`)
    return (yield* lenSizer(c, len)) + ` + ${len}`
  }
}

export const bytes_web_reader = (): Reader<Uint8Array, RuntimeCursor> => (o) => {
  const lenReader = uint_web_reader()(o)
  return (c) => {
    const len = lenReader(c)
    if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
      fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${o.maxBytesLength}`)
    const res = c.buf.subarray(c.pos, c.pos + len)
    c.pos += len
    return res
  }
}

export const bytes_web_writer = (): Writer<Uint8Array, RuntimeCursor> => (o) => {
  const lenWriter = uint_web_writer()(o)
  return (c, v) => {
    lenWriter(c, v.length)
    c.buf.set(v, c.pos)
    c.pos += v.length
  }
}

export const bytes_web_jit_reader = (): JitReader => (o) => {
  const lenReader = uint_web_jit_reader()(o)
  return function* (c) {
    const l = yield* lenReader(c)
    const len = yield* const_('len', `${l}`)
    if (o.maxBytesLength !== Infinity) {
      const failRef = yield* ref(fail)
      yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`Bytes length \${${len}} exceeds max ${
        o.maxBytesLength
      }\`)`
    }

    const res = yield* const_('res', `${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len})`)

    c.advance(len)
    return res
  }
}

export const bytes_web_jit_writer = (): JitWriter => (o) => {
  const lenWriter = uint_web_jit_writer()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${v}.length`)
    yield* lenWriter(c, `${v}.length`)
    yield* stmt`${c.buf}.set(${v}, ${c.offset()})`
    c.advance(len)
  }
}

export const bytes_node_sizer = (): Sizer<Uint8Array, RuntimeCursor> => (o) => {
  const lenSizer = uint_node_sizer()(o)
  return (c, v) => {
    return lenSizer(c, v.length) + v.length
  }
}

export const bytes_node_jit_sizer = bytes_web_jit_sizer

export const bytes_node_reader = (): Reader<Uint8Array, RuntimeCursor> => (o) => {
  const lenReader = uint_node_reader()(o)
  return (c) => {
    const len = lenReader(c)
    if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
      fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${o.maxBytesLength}`)

    const res = c.buf.subarray(c.pos, c.pos + len)
    c.pos += len
    return res
  }
}

export const bytes_node_writer = (): Writer<Uint8Array, RuntimeCursor> => (o) => {
  const lenWriter = uint_node_writer()(o)
  return (c, v) => {
    lenWriter(c, v.length)
    c.buffer.set(v, c.pos)
    c.pos += v.length
  }
}

export const bytes_node_jit_reader = (): JitReader => (o) => {
  const lenReader = uint_node_jit_reader()(o)
  return function* (c) {
    const len = yield* const_('len', `${yield* lenReader(c)}`)
    if (o.maxBytesLength !== Infinity) {
      const failRef = yield* ref(fail)
      yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`Bytes length \${${len}} exceeds max ${
        o.maxBytesLength
      }\`)`
    }

    const res = yield* const_('res', `new Uint8Array(${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len}))`)
    c.advance(len)
    return res
  }
}

export const bytes_node_jit_writer = (): JitWriter => (o) => {
  const lenWriter = uint_node_jit_writer()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${v}.length`)
    yield* lenWriter(c, len)

    yield* stmt`${c.buffer()}.set(${v}, ${c.offset()})`
    c.advance(len)
  }
}
