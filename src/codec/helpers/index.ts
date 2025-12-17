import { JitReader, JitWriter, Reader, RuntimeCursor, Writer } from '../../types.js'
import { stmt, ref, unique, let_ } from '../../jit/index.js'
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
      yield* stmt`${v} = ${c.view()}.${m}(${c.pos}, ${le ? 'true' : 'false'})`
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
      yield* stmt`${v} = ${c.buffer()}.${m}(${c.pos})`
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
      yield* stmt`${c.view()}.${m}(${c.pos}, ${v}, ${le ? 'true' : 'false'})`
      c.advance(size)
    }
  }

export const jitBufferWriter =
  <K extends BufferWrite>(m: K, size: number): JitWriter =>
  () => {
    return function* jitWrite(c, v) {
      yield* stmt`${c.buffer()}.${m}(${v}, ${c.pos})`
      c.advance(size)
    }
  }

export const jitBitwiseWriter =
  (size: number, le: boolean = false): JitWriter =>
  () => {
    return function* jitWrite(c, v) {
      for (let i = 0; i < size; i++) {
        const offset = i === 0 ? c.pos : `${c.pos} + ${i}`
        const shift = le ? i * 8 : (size - 1 - i) * 8
        const byteVal = shift === 0 ? v : `(${v} >>> ${shift})`
        yield* stmt`${c.buf}[${offset}] = ${byteVal}`
      }
      c.advance(size)
    }
  }

export const jitBitwiseReader =
  (size: number, le: boolean = false, signed: boolean = false, range?: readonly [number, number]): JitReader =>
  (o) => {
    return function* jitRead(c) {
      const parts: string[] = []

      for (let i = 0; i < size; i++) {
        const offset = i === 0 ? c.pos : `${c.pos} + ${i}`
        const shift = le ? i * 8 : (size - 1 - i) * 8
        const byteAccess = `${c.buf}[${offset}]`

        if (shift === 0) {
          parts.push(byteAccess)
        } else {
          parts.push(`(${byteAccess} << ${shift})`)
        }
      }

      const rawExpr = parts.length > 1 ? `(${parts.join(' | ')})` : parts[0]
      const v = yield* let_('v', `(${rawExpr} >>> 0)`)

      if (signed) {
        const bitDiff = 32 - size * 8
        if (bitDiff > 0) {
          yield* stmt`${v} = (${v} << ${bitDiff}) >> ${bitDiff}`
        } else {
          yield* stmt`${v} = ${v} | 0`
        }
      }

      if (o.strictRange && range) {
        const failRef = yield* ref(fail)
        yield* stmt`if (${v} < ${range[0]} || ${v} > ${range[1]}) ${failRef}('OVERFLOW', \`Value \${${v}} out of range\`)`
      }

      c.advance(size)
      return v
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

export const genericUtf8Length = (str: string) => {
  let len = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code < 0x80) len += 1
    else if (code < 0x800) len += 2
    else if (code < 0xd800 || code >= 0xe000) len += 3
    else {
      if (i + 1 < str.length) {
        const next = str.charCodeAt(i + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          i++
          len += 4
          continue
        }
      }
      len += 3
    }
  }
  return len
}
