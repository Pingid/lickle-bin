import { JitReader, JitWriter, Reader, RuntimeCursor, Writer } from '../../types.js'
import { stmt, ref, unique } from '../../jit/index.js'
import { ErrorCode, fail } from '../../error.js'

export const SCRATCH_BUF = new Uint8Array(8)
export const SCRATCH_VIEW = new DataView(SCRATCH_BUF.buffer)
export const TEXT_ENCODER = new TextEncoder()
export const TEXT_DECODER = new TextDecoder()

export const viewReader =
  <T extends number | bigint = number, K extends ViewRead = ViewRead>(
    m: K,
    size: number,
    range?: readonly [number, number],
    le?: boolean,
  ): Reader<T, RuntimeCursor> =>
  (o) => {
    if (o.strictRange && range) {
      const [lower, upper] = range
      return (c) => {
        const v = c.view[m](c.pos, le)
        if (v < lower || v > upper) fail(ErrorCode.OVERFLOW, `Value ${v} out of range`)
        c.pos += size
        return v as T
      }
    }
    return (c) => {
      const v = c.view[m](c.pos, le)
      c.pos += size
      return v as T
    }
  }

export const bufferReader =
  <T extends number | bigint = number, K extends BufferRead = BufferRead>(
    m: K,
    size: number,
    range?: readonly [number, number],
  ): Reader<T, RuntimeCursor> =>
  (o) => {
    if (o.strictRange && range) {
      const [lower, upper] = range
      return (c) => {
        const v = (c.buffer[m] as any)(c.pos)
        if (v < lower || v > upper) fail(ErrorCode.OVERFLOW, `Value ${v} out of range`)
        c.pos += size
        return v as T
      }
    }
    return (c) => {
      const v = (c.buffer[m] as any)(c.pos)
      c.pos += size
      return v as T
    }
  }

export const jitViewReader =
  <K extends ViewRead>(m: K, size: number, range?: readonly [number, number], le?: boolean): JitReader =>
  (o) => {
    return function* jitRead(c) {
      const v = yield* unique('v')
      yield* stmt`${v} = ${c.view()}.${m}(${c.offset()}, ${le ? 'true' : 'false'})`
      if (o.strictRange && range) {
        const failRef = yield* ref(fail)
        yield* stmt`if (${v} < ${range[0]} || ${v} > ${range[1]}) ${failRef}('OVERFLOW', \`Value \${${v}} out of range\`)`
      }
      c.advance(size)
      return v
    }
  }
export const jitBufferReader =
  <K extends BufferRead>(m: K, size: number, range?: readonly [number, number]): JitReader =>
  (o) => {
    return function* jitRead(c) {
      const v = yield* unique('v')
      yield* stmt`${v} = ${c.buffer()}.${m}(${c.offset()})`
      if (o.strictRange && range) {
        const failRef = yield* ref(fail)
        yield* stmt`if (${v} < ${range[0]} || ${v} > ${range[1]}) ${failRef}('OVERFLOW', \`Value \${${v}} out of range\`)`
      }
      c.advance(size)
      return v
    }
  }

export const viewWriter =
  <T extends number | bigint = number, K extends ViewWrite = ViewWrite>(
    m: K,
    size: number,
    le?: boolean,
  ): Writer<T, RuntimeCursor> =>
  () => {
    return (c, v) => {
      ;(c.view[m] as any)(c.pos, v, le)
      c.pos += size
    }
  }

export const bufferWriter =
  <T extends number | bigint = number, K extends BufferWrite = BufferWrite>(
    m: K,
    size: number,
  ): Writer<T, RuntimeCursor> =>
  () => {
    return (c, v) => {
      ;(c.buffer as any)[m](v, c.pos)
      c.pos += size
    }
  }

export const jitViewWriter =
  <K extends ViewWrite>(m: K, size: number, le?: boolean): JitWriter =>
  () => {
    return function* jitWrite(c, v) {
      yield* stmt`${c.view()}.${m}(${c.offset()}, ${v}, ${le ? 'true' : 'false'})`
      c.advance(size)
    }
  }

export const jitBufferWriter =
  <K extends BufferWrite>(m: K, size: number): JitWriter =>
  () => {
    return function* jitWrite(c, v) {
      yield* stmt`${c.buffer()}.${m}(${v}, ${c.offset()})`
      c.advance(size)
    }
  }

/**
 * Optimized Bitwise Reader
 * Bypasses DataView/Buffer methods for raw Uint8Array indexing.
 */
export const jitBitwiseReader =
  (size: number, le: boolean = false, signed: boolean = false, range?: readonly [number, number]): JitReader =>
  (o) => {
    return function* jitRead(c) {
      const v = yield* unique('v')
      let expr: string

      if (size === 1) {
        // Fast path for 8-bit
        expr = `${c.buf}[${c.offset()}]`
      } else {
        // Multi-byte path
        const parts: string[] = []
        for (let i = 0; i < size; i++) {
          const offset = c.offset(i)
          const shift = le ? i * 8 : (size - 1 - i) * 8

          if (shift === 0) {
            parts.push(`${c.buf}[${offset}]`)
          } else {
            // Use << for lower bytes to allow signed promotion if needed later
            parts.push(`(${c.buf}[${offset}] << ${shift})`)
          }
        }
        expr = `(${parts.join(' | ')})`
      }

      // 1. Assign and handle unsigned wrap-around for 32-bit (>>> 0)
      if (size === 4 && !signed) {
        yield* stmt`${v} = ${expr} >>> 0`
      } else {
        yield* stmt`${v} = ${expr}`
      }

      // 2. Handle Signedness for 8/16-bit using sign-propagation shifts
      if (signed && size < 4) {
        const bitDiff = 32 - size * 8
        yield* stmt`${v} = (${v} << ${bitDiff}) >> ${bitDiff}`
      }

      // 3. Range Checking
      if (o.strictRange && range) {
        const failRef = yield* ref(fail)
        yield* stmt`if (${v} < ${range[0]} || ${v} > ${range[1]}) ${failRef}('OVERFLOW', \`Value \${${v}} out of range\`)`
      }

      c.advance(size)
      return v
    }
  }

/**
 * Optimized Bitwise Writer
 */
export const jitBitwiseWriter =
  (size: number, le: boolean = false): JitWriter =>
  () => {
    return function* jitWrite(c, v) {
      for (let i = 0; i < size; i++) {
        const offset = c.offset(i)
        const shift = le ? i * 8 : (size - 1 - i) * 8
        const byteVal = shift === 0 ? v : `(${v} >>> ${shift})`

        // Use & 0xFF to ensure we only write the byte-part
        yield* stmt`${c.buf}[${offset}] = ${byteVal} & 0xFF`
      }
      c.advance(size)
    }
  }

type ViewMethods = {
  [K in keyof DataView]: DataView[K] extends (byteOffset: number, value: any, littleEndian?: boolean) => any ? K : never
}[keyof DataView]
type ViewRead = {
  [K in keyof DataView]: DataView[K] extends (byteOffset: number, littleEndian?: boolean) => any ? K : never
}[keyof DataView]
type ViewWrite = Exclude<ViewMethods, ViewRead>

type BufferRead = { [K in keyof Buffer]: K extends `read${string}` ? K : never }[keyof Buffer]
type BufferWrite = { [K in keyof Buffer]: K extends `write${string}` ? K : never }[keyof Buffer]

export const genericUtf8Length = (str: string): number => {
  let len = 0
  const strLen = str.length
  for (let i = 0; i < strLen; i++) {
    const c = str.charCodeAt(i)
    if (c < 0x80) {
      len += 1
    } else if (c < 0x800) {
      len += 2
    } else if (c >= 0xd800 && c <= 0xdfff) {
      // Surrogate pair handling
      if (i + 1 < strLen) {
        const next = str.charCodeAt(i + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          len += 4
          i++ // Skip the second half of the pair
          continue
        }
      }
      len += 3 // Lone surrogate
    } else {
      len += 3
    }
  }
  return len
}
