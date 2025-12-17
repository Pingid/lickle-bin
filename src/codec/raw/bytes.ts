import { uintnr, uintnw, uintjnr, uintjnw, uintjs, uintjwr, uintjww, uints, uintwr, uintww } from '../primitive/uint.js'
import { JitReader, JitSizer, JitWriter, Reader, RuntimeCursor, Sizer, Writer } from '../../types.js'
import { const_, ref, stmt } from '../../jit/index.js'
import { ErrorCode, fail } from '../../error.js'

export const bytess = (): Sizer<Uint8Array, RuntimeCursor> => (o) => {
  const lenSizer = uints()(o)
  return (c, v) => {
    return lenSizer(c, v.length) + v.length
  }
}

export const bytesjs = (): JitSizer => (o) => {
  const lenSizer = uintjs()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${v}.length`)
    return (yield* lenSizer(c, len)) + ` + ${len}`
  }
}

export const byteswr = (): Reader<Uint8Array, RuntimeCursor> => (o) => {
  const lenReader = uintwr()(o)
  return (c) => {
    const len = lenReader(c)
    if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
      fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${o.maxBytesLength}`)

    // Create a copy of the slice
    const start = c.view.byteOffset + c.pos
    const res = new Uint8Array(c.view.buffer.slice(start, start + len))
    c.pos += len
    return res
  }
}

export const bytesww = (): Writer<Uint8Array, RuntimeCursor> => (o) => {
  const lenWriter = uintww()(o)
  return (c, v) => {
    lenWriter(c, v.length)
    new Uint8Array(c.view.buffer, c.view.byteOffset + c.pos, v.length).set(v)
    c.pos += v.length
  }
}

export const bytesjwr = (): JitReader => (o) => {
  const lenReader = uintjwr()(o)
  return function* (c) {
    const l = yield* lenReader(c)
    const len = yield* const_('len', `${l}`)
    if (o.maxBytesLength !== Infinity) {
      const failRef = yield* ref(fail)
      yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`Bytes length \${${len}} exceeds max ${
        o.maxBytesLength
      }\`)`
    }

    const start = yield* const_('start', `${c.buf}.byteOffset + ${c.pos}`)
    const res = yield* const_('res', `new Uint8Array(${c.buf}.buffer.slice(${start}, ${start} + ${len}))`)
    // Use .slice to copy
    c.advance(len)
    return res
  }
}

export const bytesjww = (): JitWriter => (o) => {
  const lenWriter = uintjww()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${v}.length`)
    yield* lenWriter(c, len)
    c.advance(len)
  }
}

export const bytesnr = (): Reader<Uint8Array, RuntimeCursor> => (o) => {
  const lenReader = uintnr()(o)
  return (c) => {
    const len = lenReader(c)
    if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
      fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${o.maxBytesLength}`)

    // Create a copy in Node.js buffer
    const start = c.pos
    const end = start + len
    // Buffer.subarray references same memory, but we often want a copy for safety/immutability if buffer is reused?
    // User might expect a Uint8Array.
    // Buffer is a Uint8Array.
    // copying is safer for small buffers to avoid retaining large slab.
    const res = new Uint8Array(c.buffer.subarray(start, end))
    c.pos += len
    return res
  }
}

export const bytesnw = (): Writer<Uint8Array, RuntimeCursor> => (o) => {
  const lenWriter = uintnw()(o)
  return (c, v) => {
    lenWriter(c, v.length)
    c.buffer.set(v, c.pos)
    c.pos += v.length
  }
}

export const bytesjnr = (): JitReader => (o) => {
  const lenReader = uintjnr()(o)
  return function* (c) {
    const len = yield* const_('len', `${yield* lenReader(c)}`)
    if (o.maxBytesLength !== Infinity) {
      const failRef = yield* ref(fail)
      yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`Bytes length \${${len}} exceeds max ${
        o.maxBytesLength
      }\`)`
    }

    const res = yield* const_('res', `new Uint8Array(${c.buffer()}.subarray(${c.pos}, ${c.pos} + ${len}))`)
    c.advance(len)
    return res
  }
}

export const bytesjnw = (): JitWriter => (o) => {
  const lenWriter = uintjnw()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${v}.length`)
    yield* lenWriter(c, len)

    yield* stmt`${c.buffer()}.set(${v}, ${c.pos})`
    c.advance(len)
  }
}
