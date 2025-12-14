import { Backend, DecoderOptions, Kernel, ListOptions } from '../backend.js'
import { DEFAULT_DECODER_OPTIONS } from '../backend.js'
import { ctx, ErrorCode, fail } from '../error.js'
import { ReadCursor } from '../types.js'

interface RuntimeKernel extends Kernel {
  Num: number
  BigNum: bigint
  Str: string
  Bytes: Uint8Array
  Bool: boolean
  Buffer: Uint8Array
}

export const createReader = (userOpts?: DecoderOptions): Backend<ReadCursor, 'read', RuntimeKernel> => {
  const opts = { ...DEFAULT_DECODER_OPTIONS, ...userOpts }
  const DEC = new TextDecoder()

  return {
    mode: 'read',
    bool,
    i8,
    u8,

    i16,
    u16,
    f16,

    i32,
    u32,
    f32,

    i64,
    u64,
    f64,

    varint,

    str: str(DEC, opts),
    bytes: bytes(opts),
    struct: opts.debug ? debugStruct : optimizedStruct,
    tuple: tuple(opts),
    list: list(opts),

    wrap:
      <T>(internal: (c: ReadCursor) => T) =>
      (input: Uint8Array, offset = 0) =>
        internal({
          buf: input,
          view: new DataView(input.buffer, input.byteOffset, input.byteLength),
          pos: offset,
        }),
  }
}

// ==========================================
// Boolean
// ==========================================
const bool = () => (c: ReadCursor) => {
  const v = c.view.getUint8(c.pos)
  c.pos += 1
  return v !== 0
}

// ==========================================
// 8-Bit
// ==========================================
const i8 = () => (c: ReadCursor) => {
  const v = c.view.getInt8(c.pos)
  c.pos += 1
  return v
}

const u8 = () => (c: ReadCursor) => {
  const v = c.view.getUint8(c.pos)
  c.pos += 1
  return v
}

// ==========================================
// 16-Bit
// ==========================================

const i16 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getInt16(c.pos, le)
    c.pos += 2
    return v
  }
}

const u16 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getUint16(c.pos, le)
    c.pos += 2
    return v
  }
}

const f16 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getFloat16(c.pos, le)
    c.pos += 2
    return v
  }
}

// ==========================================
// 32-Bit
// ==========================================

const i32 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getInt32(c.pos, le)
    c.pos += 4
    return v
  }
}

const u32 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getUint32(c.pos, le)
    c.pos += 4
    return v
  }
}

const f32 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getFloat32(c.pos, le)
    c.pos += 4
    return v
  }
}

// ==========================================
// 64-Bit
// ==========================================

const i64 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getBigInt64(c.pos, le)
    c.pos += 8
    return v
  }
}

const u64 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getBigUint64(c.pos, le)
    c.pos += 8
    return v
  }
}

const f64 = (le?: boolean) => {
  return (c: ReadCursor) => {
    const v = c.view.getFloat64(c.pos, le)
    c.pos += 8
    return v
  }
}
// ==========================================
// VarInt
// ==========================================

const varint = () => (c: ReadCursor) => {
  let result = 0
  let shift = 0
  while (true) {
    const byte = c.view.getUint8(c.pos)
    c.pos += 1
    result += (byte & 0x7f) * 2 ** shift
    if ((byte & 0x80) === 0) break
    shift += 7
  }
  return result
}

// ==========================================
// String
// ==========================================

const str = (dec: TextDecoder, opts: DecoderOptions) => () => (c: ReadCursor) => {
  const len = c.view.getUint32(c.pos, false) // BE
  c.pos += 4

  if (opts.maxBytesLength !== undefined && len > opts.maxBytesLength) {
    fail(ErrorCode.OVERFLOW, `String length ${len} exceeds max ${opts.maxBytesLength}`, c.pos)
  }

  // Bounds Check: Payload

  const v = dec.decode(c.buf.subarray(c.pos, c.pos + len))
  c.pos += len
  return v
}

// ==========================================
// Bytes
// ==========================================

const bytes = (opts: DecoderOptions) => () => (c: ReadCursor) => {
  const len = c.view.getUint32(c.pos, false) // BE
  c.pos += 4

  if (opts.maxBytesLength !== undefined && len > opts.maxBytesLength) {
    fail(ErrorCode.OVERFLOW, `Bytes length ${len} exceeds max ${opts.maxBytesLength}`, c.pos)
  }

  const v = c.buf.slice(c.pos, c.pos + len)
  c.pos += len
  return v
}

// ==========================================
// List
// ==========================================
const list = (opts: DecoderOptions) => (inner: (c: ReadCursor) => any, listOpts: ListOptions) => {
  const readLen = listOpts?.varint ? varint() : u32()
  const innerFn = opts.debug ? listDebug(inner) : listInner(inner)
  const maxLength = opts.maxListLength
  if (maxLength !== undefined) {
    return (c: ReadCursor) => {
      const len = readLen(c)
      if (len > maxLength) {
        fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${opts.maxListLength}`, c.pos)
      }
      return innerFn(c, len)
    }
  }
  return (c: ReadCursor) => innerFn(c, readLen(c))
}

const listInner = (inner: (c: ReadCursor) => any) => (c: ReadCursor, len: number) => {
  const arr = new Array(len)
  for (let i = 0; i < len; i++) {
    arr[i] = inner(c)
  }
  return arr
}

const listDebug = (inner: (c: ReadCursor) => any) => (c: ReadCursor, len: number) => {
  const arr = new Array(len)
  for (let i = 0; i < len; i++) {
    ctx(i, () => (arr[i] = inner(c)))
  }
  return arr
}

// ==========================================
// Tuple
// ==========================================
const tuple = (opts: DecoderOptions) => (items: ((c: ReadCursor) => any)[]) => {
  if (opts.debug) {
    return (c: ReadCursor) => {
      const arr = new Array(items.length)
      for (let i = 0; i < items.length; i++) {
        ctx(i, () => (arr[i] = items[i]!(c)))
      }
      return arr
    }
  }
  return (c: ReadCursor) => {
    const arr = new Array(items.length)
    for (let i = 0; i < items.length; i++) {
      arr[i] = items[i]!(c)
    }
    return arr
  }
}

// ==========================================
// Struct
// ==========================================

const debugStruct = (shape: Record<string, (c: ReadCursor) => any>): ((c: ReadCursor) => any) => {
  return (c) => {
    const result: any = {}
    for (const key in shape) {
      ctx(key, () => {
        result[key] = shape[key]!(c)
      })
    }
    return result
  }
}

// This creates distinct code paths so V8 can inline the decoders.
const optimizedStruct = (shape: Record<string, (c: ReadCursor) => any>): ((c: ReadCursor) => any) => {
  const fields = Object.keys(shape).map((key) => ({ key, fn: shape[key] }))
  const len = fields.length

  if (len === 1) {
    const f0 = fields[0]!
    return (c) => {
      const r: any = {}
      r[f0.key] = f0.fn!(c)
      return r
    }
  }

  if (len === 2) {
    const [f0, f1] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      return r
    }
  }

  if (len === 3) {
    const [f0, f1, f2] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      return r
    }
  }

  if (len === 4) {
    const [f0, f1, f2, f3] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      r[f3!.key] = f3!.fn!(c)
      return r
    }
  }

  if (len === 5) {
    const [f0, f1, f2, f3, f4] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      r[f3!.key] = f3!.fn!(c)
      r[f4!.key] = f4!.fn!(c)
      return r
    }
  }

  if (len === 6) {
    const [f0, f1, f2, f3, f4, f5] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      r[f3!.key] = f3!.fn!(c)
      r[f4!.key] = f4!.fn!(c)
      r[f5!.key] = f5!.fn!(c)
      return r
    }
  }

  if (len === 7) {
    const [f0, f1, f2, f3, f4, f5, f6] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      r[f3!.key] = f3!.fn!(c)
      r[f4!.key] = f4!.fn!(c)
      r[f5!.key] = f5!.fn!(c)
      r[f6!.key] = f6!.fn!(c)
      return r
    }
  }

  if (len === 8) {
    const [f0, f1, f2, f3, f4, f5, f6, f7] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      r[f3!.key] = f3!.fn!(c)
      r[f4!.key] = f4!.fn!(c)
      r[f5!.key] = f5!.fn!(c)
      r[f6!.key] = f6!.fn!(c)
      r[f7!.key] = f7!.fn!(c)
      return r
    }
  }

  if (len === 9) {
    const [f0, f1, f2, f3, f4, f5, f6, f7, f8] = fields
    return (c) => {
      const r: any = {}
      r[f0!.key] = f0!.fn!(c)
      r[f1!.key] = f1!.fn!(c)
      r[f2!.key] = f2!.fn!(c)
      r[f3!.key] = f3!.fn!(c)
      r[f4!.key] = f4!.fn!(c)
      r[f5!.key] = f5!.fn!(c)
      r[f6!.key] = f6!.fn!(c)
      r[f7!.key] = f7!.fn!(c)
      r[f8!.key] = f8!.fn!(c)
      return r
    }
  }

  return (c) => {
    const result: any = {}
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i]!
      result[field.key] = field.fn!(c)
    }
    return result
  }
}
