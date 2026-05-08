import {
  uint_node_reader,
  uint_node_writer,
  uint_node_jit_reader,
  uint_node_jit_writer,
  uint_web_jit_sizer,
  uint_web_jit_reader,
  uint_web_jit_writer,
  uint_web_sizer,
  uint_web_reader,
  uint_web_writer,
  varintLength,
} from '../primitive/uint.js'
import {
  codec,
  Codec,
  isFixedSize,
  JitReader,
  JitSizer,
  JitWriter,
  Reader,
  Cursor,
  Sizer,
  Writer,
} from '../../types.js'
import { genericUtf8Length, TEXT_DECODER, TEXT_ENCODER } from '../helpers/index.js'
import { const_, else_, if_, ref, stmt, unique } from '../../jit/index.js'
import { ErrorCode, fail } from '../../error.js'

export type StringOptions = { length?: Codec<number> }

const SHIFT_THRESHOLD = 4096

export const str_web_sizer =
  (opts?: StringOptions): Sizer<string, Cursor> =>
  (o) => {
    const lenSizer = lenCodec(opts).s!(o)
    return (c, v) => {
      const len = genericUtf8Length(v)
      return lenSizer(c, len) + len
    }
  }

export const str_web_jit_sizer =
  (opts?: StringOptions): JitSizer =>
  (o) => {
    const lenSizer = lenCodec(opts).js!(o)
    return function* (c, v) {
      const genericUtf8LengthRef = yield* ref(genericUtf8Length)
      const len = yield* const_('len', `${genericUtf8LengthRef}(${v})`)
      return (yield* lenSizer(c, len)) + ` + ${len}`
    }
  }

export const str_web_reader =
  (opts?: StringOptions): Reader<string, Cursor> =>
  (o) => {
    const lenReader = lenCodec(opts).wr!(o)
    return (c) => {
      const len = lenReader(c)

      // Manual ASCII decoding for short strings (significant speedup)
      if (len < 12) {
        let res = ''
        const end = c.pos + len
        for (let i = c.pos; i < end; i++) {
          res += String.fromCharCode(c.buf[i]!)
        }
        c.pos = end
        return res
      }

      // Fallback to TextDecoder for multi-byte or long strings
      const s = TEXT_DECODER.decode(c.buf.subarray(c.pos, c.pos + len))
      c.pos += len
      return s
    }
  }

export const str_web_writer =
  (opts?: StringOptions): Writer<string, Cursor> =>
  (o) => {
    const lc = lenCodec(opts)
    const lenWriter = lc.ww!(o)

    if (isFixedSize(lc)) {
      return (c, v) => {
        const result = TEXT_ENCODER.encodeInto(v, c.buf.subarray(c.pos + lc.size))
        lenWriter(c, result.written)
        c.pos += result.written + lc.size
        return
      }
    }

    return (c, v) => {
      // When larger than the shift threshold (eg: 4kb), we first write the length and then encode the string into a new buffer.
      if (v.length > SHIFT_THRESHOLD) {
        const byteLen = genericUtf8Length(v)
        lenWriter(c, byteLen)
        TEXT_ENCODER.encodeInto(v, c.buf.subarray(c.pos, c.pos + byteLen))
        c.pos += byteLen
        return
      }
      const start = c.pos
      // Encode the string into the buffer leaving 1 byte for the length.
      const result = TEXT_ENCODER.encodeInto(v, c.buf.subarray(start + 1))
      // If the string is short, we can write the length directly.
      if (result.written < 128) {
        c.buf[start] = result.written
        c.pos = start + 1 + result.written
        return
      }

      // If the string length takes more than 1 byte we need to shift the buffer to make room for the length.
      const actualLen = varintLength(result.written)
      c.buf.copyWithin(start + actualLen, start + 1, start + 1 + result.written)
      lenWriter(c, result.written)
      c.pos = start + actualLen + result.written
      return
    }
  }

export const str_web_jit_reader =
  (opts?: StringOptions): JitReader =>
  (o) => {
    const lc = lenCodec(opts)
    const lenReader = (o.target === 'node' ? (lc.jnr ?? lc.jwr) : lc.jwr)!(o)

    return function* (c) {
      const len = yield* const_('len', `${yield* lenReader(c)}`)
      const res = yield* unique('res')

      // Security check
      if (o.maxBytesLength !== Infinity) {
        const failRef = yield* ref(fail)
        yield* stmt`if (${len} > ${o.maxBytesLength}) ${failRef}('OVERFLOW', \`String length \${${len}} exceeds max ${o.maxBytesLength}\`)`
      }

      // ASCII Fast-Path: Manual loop for short strings (no subarray allocation)
      yield* if_(`${len} < 12`, function* () {
        yield* stmt`let s = ""`
        yield* stmt`const end = ${c.offset()} + ${len}`
        yield* stmt`for (let i = ${c.offset()}; i < end; i++) s += String.fromCharCode(${c.buf}[i])`
        yield* stmt`${res} = s`
      })

      yield* else_(function* () {
        // Slow Path: Use TextDecoder for longer or multi-byte strings
        const decoder = yield* ref(TEXT_DECODER)
        const sub = `${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len})`
        yield* stmt`${res} = ${decoder}.decode(${sub})`
      })

      c.advance(len)
      return res
    }
  }

export const str_web_jit_writer =
  (opts?: StringOptions): JitWriter =>
  (o) => {
    const lc = lenCodec(opts)
    const lenWriter = (o.target === 'node' ? (lc.jnw ?? lc.jww) : lc.jww)!(o)

    // PATH A: Fixed-size prefix (No shifting required)
    if (isFixedSize(lc)) {
      return function* (c, v) {
        const encoder = yield* ref(TEXT_ENCODER)
        const res = yield* const_('res', `${encoder}.encodeInto(${v}, ${c.buf}.subarray(${c.offset(lc.size)}))`)
        const written = yield* const_('written', `${res}.written`)
        yield* lenWriter(c, written)
        c.advance(written)
      }
    }

    // PATH B & C: Variable-size prefix (e.g., Varint).
    // Flush any pending static offset BEFORE the conditionals: an inner branch
    // that flushes only mutates the compile-time state, but the flush itself
    // would be emitted inside that branch — siblings would then see a stale
    // staticOffset=0 at code-gen while runtime pos is still un-advanced.
    return function* (c, v) {
      c.flush()
      const vLen = yield* const_('vLen', `${v}.length`)
      const encoder = yield* ref(TEXT_ENCODER)

      yield* if_(`${vLen} < ${SHIFT_THRESHOLD}`, function* () {
        // Guess 1-byte length prefix
        const sub = yield* const_('sub', `${c.buf}.subarray(${c.offset(1)})`)
        const res = yield* const_('res', `${encoder}.encodeInto(${v}, ${sub})`)
        const written = yield* const_('written', `${res}.written`)

        yield* if_(`${written} < 128`, function* () {
          yield* stmt`${c.buf}[${c.offset()}] = ${written}`
          c.advance(`${written} + 1`)
        })
        yield* else_(function* () {
          // Shift data to make room for larger varint
          const varintLenRef = yield* ref(varintLength)
          const actualPrefix = yield* const_('p', `${varintLenRef}(${written})`)
          yield* stmt`${c.buf}.copyWithin(${c.offset()} + ${actualPrefix}, ${c.offset()} + 1, ${c.offset()} + 1 + ${written})`
          yield* lenWriter(c, written)
          c.advance(written)
        })
      })

      yield* else_(function* () {
        // Large string path: Two-pass to avoid huge memory moves
        const utf8LenRef = yield* ref(genericUtf8Length)
        const len = yield* const_('len', `${utf8LenRef}(${v})`)
        yield* lenWriter(c, len)
        yield* stmt`${encoder}.encodeInto(${v}, ${c.buf}.subarray(${c.offset()}, ${c.offset()} + ${len}))`
        c.advance(len)
      })
    }
  }

export const str_node_reader =
  (opts?: StringOptions): Reader<string, Cursor> =>
  (o) => {
    const lenReader = opts?.length?.nr?.(o) ?? uint_node_reader()(o)
    return (c) => {
      const len = lenReader(c)
      if (o.maxBytesLength !== Infinity && len > o.maxBytesLength)
        fail(ErrorCode.OVERFLOW, `String length ${len} exceeds max ${o.maxBytesLength}`)

      const s = c.buffer.toString('utf8', c.pos, c.pos + len)
      c.pos += len
      return s
    }
  }

export const str_node_writer =
  (opts?: StringOptions): Writer<string, Cursor> =>
  (o) => {
    const lenWriter = opts?.length?.nw?.(o) ?? uint_node_writer()(o)
    return (c, v) => {
      const len = Buffer.byteLength(v)
      lenWriter(c, len)
      c.buffer.write(v, c.pos, len, 'utf8')
      c.pos += len
    }
  }

export const str_node_jit_reader =
  (opts?: StringOptions): JitReader =>
  (o) => {
    const lenReader = opts?.length?.jnr?.(o) ?? uint_node_jit_reader()(o)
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

export const str_node_jit_writer =
  (opts?: StringOptions): JitWriter =>
  (o) => {
    const lenWriter = opts?.length?.jnw?.(o) ?? uint_node_jit_writer()(o)
    return function* (c, v) {
      const len = yield* const_('len', `Buffer.byteLength(${v})`)
      yield* lenWriter(c, len)

      yield* stmt`${c.buffer()}.write(${v}, ${c.offset()}, ${len}, 'utf8')`
      c.advance(len)
    }
  }

export const str_node_sizer = str_web_sizer
export const str_node_jit_sizer = str_web_jit_sizer

const lenCodec = (opts?: StringOptions) => opts?.length ?? uint()
const uint = () =>
  codec({
    name: 'uint',
    s: uint_web_sizer(),
    js: uint_web_jit_sizer(),
    wr: uint_web_reader(),
    ww: uint_web_writer(),
    nr: uint_node_reader(),
    nw: uint_node_writer(),
    jnr: uint_node_jit_reader(),
    jnw: uint_node_jit_writer(),
    jwr: uint_web_jit_reader(),
    jww: uint_web_jit_writer(),
  })
