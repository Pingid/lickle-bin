import {
  uintnr,
  uintnw,
  uintjnr,
  uintjnw,
  uintjs,
  uintjwr,
  uintjww,
  uints,
  uintwr,
  uintww,
  varintLength,
} from '../primitive/uint.js'
import { JitReader, JitSizer, JitWriter, Reader, RuntimeCursor, Sizer, Writer } from '../../types.js'
import { genericUtf8Length, TEXT_DECODER, TEXT_ENCODER } from '../helpers/index.js'
import { const_, else_, if_, ref, stmt } from '../../jit/index.js'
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
    const strLen = v.length

    // 1. FAST PATH: ASCII Guess (for strings < 128 chars)
    // If strLen < 128, the varint length is guaranteed to be 1 byte.
    if (strLen < 128) {
      // Reserve 1 byte for length, encode directly into the rest
      const sub = new Uint8Array(c.buf.buffer, c.buf.byteOffset + c.pos + 1, c.buf.byteLength - (c.pos + 1))
      const res = TEXT_ENCODER.encodeInto(v, sub)

      // Now we know the exact byte length without a separate pass!
      const bytesWritten = res.written

      // If the encoded bytes still fit in a 1-byte varint (most likely)
      if (bytesWritten < 128) {
        c.buf[c.pos] = bytesWritten // Write length at the reserved byte
        c.pos += 1 + bytesWritten // Advance cursor
        return
      }

      // Edge case: string was < 128 chars but > 127 bytes (multi-byte chars)
      // We need to shift the data over to make room for a larger varint
      const actualLenSize = varintLength(bytesWritten) // e.g., 2
      c.buf.copyWithin(c.pos + actualLenSize, c.pos + 1, c.pos + 1 + bytesWritten)
      lenWriter(c, bytesWritten) // This writes at c.pos and advances pos
      c.pos += bytesWritten // Add the payload length
      return
    }

    // 2. SLOW PATH: Large Strings
    // For large strings, calculating length once is cheaper than shifting megabytes of data.
    const byteLen = genericUtf8Length(v)
    lenWriter(c, byteLen)
    const sub = new Uint8Array(c.buf.buffer, c.buf.byteOffset + c.pos, byteLen)
    TEXT_ENCODER.encodeInto(v, sub)
    c.pos += byteLen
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
    const vLen = yield* const_('vLen', `${v}.length`)
    const encoder = yield* ref(TEXT_ENCODER)

    // 1. Guessing Strategy: If string length < 128, the varint length is likely 1 byte.
    yield* if_(`${vLen} < 128`, function* () {
      // Reserve pos + 1 and encode
      const sub = yield* const_('sub', `${c.buf}.subarray(${c.offset(1)}, ${c.offset()} + 1 + ${vLen} * 3)`)
      const res = yield* const_('res', `${encoder}.encodeInto(${v}, ${sub})`)
      const written = yield* const_('written', `${res}.written`)

      // Most common case: The byte length also fits in 1-byte varint
      yield* if_(`${written} < 128`, function* () {
        yield* stmt`${c.buf}[${c.offset()}] = ${written}`
        c.advance(`${written} + 1`)
      })
      yield* else_(function* () {
        // Rare case: Short string but multi-byte chars caused overflow (>127 bytes)
        const utf8Len = yield* ref(genericUtf8Length)
        const actualLen = yield* const_('actualLen', `${utf8Len}(${v})`)
        yield* lenWriter(c, actualLen)
        // Re-encode at the now-correct offset
        yield* stmt`${encoder}.encodeInto(${v}, ${c.buf}.subarray(${c.offset()}))`
        c.advance(actualLen)
      })
    })

    // 2. Slow Path: For large strings, a double-pass is safer than shifting large buffers
    yield* else_(function* () {
      const utf8Len = yield* ref(genericUtf8Length)
      const len = yield* const_('len', `${utf8Len}(${v})`)
      yield* lenWriter(c, len)
      yield* stmt`${encoder}.encodeInto(${v}, ${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len}))`
      c.advance(len)
    })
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
    const len = yield* const_('len', `Buffer.byteLength(${v})`)
    yield* lenWriter(c, len)

    yield* stmt`${c.buffer()}.write(${v}, ${c.offset()}, ${len}, 'utf8')`
    c.advance(len)
  }
}
