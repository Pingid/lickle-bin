import { stmt, unique, if_, else_, while_, rangeCheck, WithScope, Gen, else_if, let_ } from '../../jit/index.js'
import { JitReader, JitSizer, JitWriter, Reader, Cursor, Sizer, Writer } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'

const RANGE = [0, 4294967295] as const

export const uint_web_sizer = (): Sizer<number, Cursor> => () => (_c, v) => varintLength(v)

export const uint_web_jit_sizer = (): JitSizer => () => {
  return function* jitSize(_c, v) {
    return yield* jitVarintLength(v)
  }
}

export const uint_web_reader = (): Reader<number, Cursor> => (o) => {
  return (c) => {
    let result = 0
    let shift = 0
    while (true) {
      const byte = c.view.getUint8(c.pos)
      c.pos += 1
      result += (byte & 0x7f) * 2 ** shift
      if ((byte & 0x80) === 0) break
      shift += 7
    }
    if (o.strictRange && result > RANGE[1]) fail(ErrorCode.OVERFLOW, `Value ${result} out of range`)
    return result
  }
}

export const uint_web_writer = (): Writer<number, Cursor> => (o) => {
  return (c, v) => {
    if (o.strictRange && (v < RANGE[0] || v > RANGE[1])) fail(ErrorCode.OVERFLOW, `Value ${v} out of range`)

    while (v > 127) {
      c.view.setUint8(c.pos, (v & 127) | 128)
      c.pos += 1
      v = Math.floor(v / 128)
    }
    c.view.setUint8(c.pos, v)
    c.pos += 1
  }
}

export const uint_web_jit_reader = (): JitReader => (o) => {
  return function* jitRead(c) {
    const v = yield* unique('v')
    const shift = yield* unique('shift')
    const byte = yield* unique('byte')

    yield* stmt`${byte} = ${c.buf}[${c.offset()}]`
    c.advance(1)
    c.flush()

    yield* if_(`(${byte} & 0x80) === 0`, function* () {
      yield* stmt`${v} = ${byte}`
    })
    yield* else_(function* () {
      yield* stmt`${v} = ${byte} & 0x7f`
      yield* stmt`${shift} = 7`
      yield* while_('true', function* () {
        yield* stmt`${byte} = ${c.buf}[${c.offset()}]`
        c.advance(1)
        yield* stmt`${v} += (${byte} & 0x7f) * 2 ** ${shift}`
        yield* stmt`if ((${byte} & 0x80) === 0) break`
        yield* stmt`${shift} += 7`
      })
    })

    if (o.strictRange) yield* rangeCheck(v, null, RANGE[1], ErrorCode.OVERFLOW)
    return v
  }
}

export const uint_web_jit_writer = (): JitWriter => (o) => {
  return function* jitWrite(c, v) {
    if (o.strictRange) yield* rangeCheck(v, RANGE[0], RANGE[1], ErrorCode.OVERFLOW)

    const val = yield* unique('val')
    c.flush()
    yield* if_(`${v} < 128`, function* () {
      yield* stmt`${c.buf}[${c.offset()}] = ${v}`
      c.advance(1)
    })
    yield* else_(function* () {
      yield* stmt`${val} = ${v}`
      yield* while_(`${val} > 127`, function* () {
        yield* stmt`${c.buf}[${c.offset()}] = (${val} & 127) | 128`
        c.advance(1)
        yield* stmt`${val} = Math.floor(${val} / 128)`
      })
      yield* stmt`${c.buf}[${c.offset()}] = ${val}`
      c.advance(1)
    })
  }
}

export const uint_node_sizer = uint_web_sizer

export const uint_node_jit_sizer = uint_web_jit_sizer

export const uint_node_reader = (): Reader<number, Cursor> => (o) => {
  return (c) => {
    let result = 0
    let shift = 0
    while (true) {
      const byte = c.buffer.readUInt8(c.pos)
      c.pos += 1
      result += (byte & 0x7f) * 2 ** shift
      if ((byte & 0x80) === 0) break
      shift += 7
    }
    if (o.strictRange && result > RANGE[1]) fail(ErrorCode.OVERFLOW, `Value ${result} out of range`)
    return result
  }
}

export const uint_node_writer = (): Writer<number, Cursor> => (o) => {
  return (c, v) => {
    if (o.strictRange && (v < RANGE[0] || v > RANGE[1])) fail(ErrorCode.OVERFLOW, `Value ${v} out of range`)

    while (v > 127) {
      c.buffer[c.pos] = (v & 127) | 128
      c.pos += 1
      v = Math.floor(v / 128)
    }
    c.buffer[c.pos] = v
    c.pos += 1
  }
}

export const uint_node_jit_reader = (): JitReader => (o) => {
  return function* jitRead(c) {
    const v = yield* unique('v')
    const shift = yield* unique('shift')
    const byte = yield* unique('byte')
    const buf = c.buffer()

    yield* stmt`${byte} = ${buf}[${c.offset()}]`
    c.advance(1)
    c.flush()
    yield* if_(`(${byte} & 0x80) === 0`, function* () {
      yield* stmt`${v} = ${byte}`
    })
    yield* else_(function* () {
      yield* stmt`${v} = ${byte} & 0x7f`
      yield* stmt`${shift} = 7`
      yield* while_('true', function* () {
        yield* stmt`${byte} = ${buf}[${c.offset()}]`
        c.advance(1)
        yield* stmt`${v} += (${byte} & 0x7f) * 2 ** ${shift}`
        yield* stmt`if ((${byte} & 0x80) === 0) break`
        yield* stmt`${shift} += 7`
      })
    })

    if (o.strictRange) yield* rangeCheck(v, null, RANGE[1], ErrorCode.OVERFLOW)
    return v
  }
}

export const uint_node_jit_writer = (): JitWriter => (o) => {
  return function* jitWrite(c, v) {
    if (o.strictRange) yield* rangeCheck(v, RANGE[0], RANGE[1], ErrorCode.OVERFLOW)

    const val = yield* unique('val')
    const buf = c.buffer()
    c.flush()
    yield* if_(`${v} < 128`, function* () {
      yield* stmt`${buf}[${c.offset()}] = ${v}`
      c.advance(1)
    })
    yield* else_(function* () {
      yield* stmt`${val} = ${v}`
      yield* while_(`${val} > 127`, function* () {
        yield* stmt`${buf}[${c.offset()}] = (${val} & 127) | 128`
        c.advance(1)
        yield* stmt`${val} = Math.floor(${val} / 128)`
      })
      yield* stmt`${buf}[${c.offset()}] = ${val}`
      c.advance(1)
    })
  }
}

// LEB128 varint length thresholds: each byte carries 7 bits, so the n-byte cap
// is 2^(7n). For JS `number` (≤ MAX_SAFE_INTEGER = 2^53-1) we never need more
// than 8 bytes; the 9-byte fallback is just a safe upper bound for anything
// larger that someone might still pass in.
export const varintLength = (v: number): number => {
  if (v < 128) return 1
  if (v < 16384) return 2
  if (v < 2097152) return 3
  if (v < 268435456) return 4
  if (v < 34359738368) return 5
  if (v < 4398046511104) return 6
  if (v < 562949953421312) return 7
  if (v < 72057594037927936) return 8
  return 9
}

export function* jitVarintLength(v: string): Gen<WithScope, string> {
  const len = yield* let_('len', '0')
  yield* if_(`${v} < 128`, function* () {
    yield* stmt`${len} = 1`
  })
  yield* else_if(`${v} < 16384`, function* () {
    yield* stmt`${len} = 2`
  })
  yield* else_if(`${v} < 2097152`, function* () {
    yield* stmt`${len} = 3`
  })
  yield* else_if(`${v} < 268435456`, function* () {
    yield* stmt`${len} = 4`
  })
  yield* else_if(`${v} < 34359738368`, function* () {
    yield* stmt`${len} = 5`
  })
  yield* else_if(`${v} < 4398046511104`, function* () {
    yield* stmt`${len} = 6`
  })
  yield* else_if(`${v} < 562949953421312`, function* () {
    yield* stmt`${len} = 7`
  })
  yield* else_if(`${v} < 72057594037927936`, function* () {
    yield* stmt`${len} = 8`
  })
  yield* else_(function* () {
    yield* stmt`${len} = 9`
  })
  return len
}
