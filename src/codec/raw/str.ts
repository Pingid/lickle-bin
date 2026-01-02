import { uintnr, uintnw, uintjnr, uintjnw, uintjs, uintjwr, uintjww, uints, uintwr, uintww } from '../primitive/uint.js'
import { JitReader, JitSizer, JitWriter, Reader, RuntimeCursor, Sizer, Writer } from '../../types.js'
import { genericUtf8Length, TEXT_DECODER, TEXT_ENCODER } from '../helpers/index.js'
import { const_, ref, stmt } from '../../jit/index.js'
import { ErrorCode, fail } from '../../error.js'

export const strs = (): Sizer<string, RuntimeCursor> => (o) => {
  const lenSizer = uints()(o)
  return (c, v) => {
    const len = genericUtf8Length(v)
    return lenSizer(c, len) + len
  }
}

export const strjs = (): JitSizer => (o) => {
  const lenSizer = uintjs()(o)
  return function* (c, v) {
    const genericUtf8LengthRef = yield* ref(genericUtf8Length)
    const len = yield* const_('len', `${genericUtf8LengthRef}(${v})`)
    return (yield* lenSizer(c, len)) + ` + ${len}`
  }
}

export const strwr = (): Reader<string, RuntimeCursor> => (o) => {
  const lenReader = uintwr()(o)
  return (c) => {
    const len = lenReader(c)
    if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
      fail(ErrorCode.OVERFLOW, `String length ${len} exceeds max ${o.maxBytesLength}`)

    // Fast path for short strings (ASCII)
    if (len < 64) {
      let res = ''
      for (let i = 0; i < len; i++) {
        res += String.fromCharCode(c.view.getUint8(c.pos + i))
      }
      c.pos += len
      return res
    }

    // We can't easily use TextDecoder on a specific slice of DataView without creating a TypedArray view on it.
    // c.view.buffer is the ArrayBuffer.
    const start = c.view.byteOffset + c.pos
    const sub = new Uint8Array(c.view.buffer, start, len)
    const s = TEXT_DECODER.decode(sub)
    c.pos += len
    return s
  }
}

export const strww = (): Writer<string, RuntimeCursor> => (o) => {
  const lenWriter = uintww()(o)
  return (c, v) => {
    const len = genericUtf8Length(v)
    lenWriter(c, len)
    // TextEncoder encodeInto is fastest if available
    const sub = new Uint8Array(c.view.buffer, c.view.byteOffset + c.pos, len)
    const res = TEXT_ENCODER.encodeInto(v, sub)
    if (res.written !== len) {
      // Should ideally not happen if genericUtf8Length is correct
      // Fallback or error?
    }
    c.pos += len
  }
}

export const strjwr = (): JitReader => (o) => {
  const lenReader = uintjwr()(o)
  return function* (c) {
    const len = yield* const_('len', `${yield* lenReader(c)}`)
    if (o.maxBytesLength !== Infinity) {
      const failRef = yield* ref(fail)
      yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`String length \${${len}} exceeds max ${o.maxBytesLength}\`)`
    }

    const sub = yield* const_('sub', `${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len})`)
    const s = yield* const_('s', `${yield* ref(TEXT_DECODER)}.decode(${sub})`)
    c.advance(len)
    return s
  }
}

export const strjww = (): JitWriter => (o) => {
  const lenWriter = uintjww()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${yield* ref(genericUtf8Length)}(${v})`)
    yield* lenWriter(c, len)
    const sub = yield* const_('sub', `${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len})`)
    yield* stmt`${yield* ref(TEXT_ENCODER)}.encodeInto(${v}, ${sub})`
    c.advance(len)
  }
}

export const strnr = (): Reader<string, RuntimeCursor> => (o) => {
  const lenReader = uintnr()(o)
  return (c) => {
    const len = lenReader(c)
    if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
      fail(ErrorCode.OVERFLOW, `String length ${len} exceeds max ${o.maxBytesLength}`)

    const s = c.buffer.toString('utf8', c.pos, c.pos + len)
    c.pos += len
    return s
  }
}

export const strnw = (): Writer<string, RuntimeCursor> => (o) => {
  const lenWriter = uintnw()(o)
  return (c, v) => {
    const len = Buffer.byteLength(v)
    lenWriter(c, len)
    c.buffer.write(v, c.pos, len, 'utf8')
    c.pos += len
  }
}

export const strjnr = (): JitReader => (o) => {
  const lenReader = uintjnr()(o)
  return function* (c) {
    const len = yield* const_('len', `${yield* lenReader(c)}`)
    if (o.maxBytesLength !== Infinity) {
      const failRef = yield* ref(fail)
      yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`String length \${${len}} exceeds max ${o.maxBytesLength}\`)`
    }

    const s = yield* const_('s', `${c.buffer()}.toString('utf8', ${c.offset()}, ${c.offset()} + ${len})`)
    c.advance(len)
    return s
  }
}

export const strjnw = (): JitWriter => (o) => {
  const lenWriter = uintjnw()(o)
  return function* (c, v) {
    const len = yield* const_('len', `${yield* ref(Buffer.byteLength)}(${v})`)
    yield* lenWriter(c, len)

    yield* stmt`${c.buffer()}.write(${v}, ${c.offset()}, ${len}, 'utf8')`
    c.advance(len)
  }
}
