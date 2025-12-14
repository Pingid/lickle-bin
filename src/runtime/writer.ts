import { Backend, Kernel, EncoderOptions, DEFAULT_ENCODER_OPTIONS, ListOptions } from '../backend.js'
import { ctx, ErrorCode, fail } from '../error.js'
import { WriteCursor } from '../types.js'

interface RuntimeKernel extends Kernel {
  Num: number
  BigNum: bigint
  Str: string
  Bytes: Uint8Array
  Bool: boolean
  Buffer: Uint8Array<ArrayBufferLike>
}

export const createWriter = (userOpts?: EncoderOptions): Backend<WriteCursor, 'write', RuntimeKernel> => {
  const opts = { ...DEFAULT_ENCODER_OPTIONS, ...userOpts }
  const ENC = new TextEncoder()

  return {
    mode: 'write',
    bool: bool(opts),
    i8: i8(opts),
    u8: u8(opts),

    i16: (le) => i16(opts, le),
    u16: (le) => u16(opts, le),
    f16: (le) => f16(opts, le),

    i32: (le) => i32(opts, le),
    u32: (le) => u32(opts, le),
    f32: (le) => f32(opts, le),

    i64: (le) => i64(opts, le),
    u64: (le) => u64(opts, le),
    f64: (le) => f64(opts, le),

    varint: varint(opts),

    str: str(ENC),
    bytes: bytes(),
    struct: struct(opts),
    tuple: tuple(opts),
    list: list(opts),

    wrap:
      (fn) =>
      (val: any, buf: Uint8Array, offset = 0) => {
        const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
        const cursor = { buf, view, pos: offset }
        fn(cursor, val)
        return cursor.pos
      },
  }
}

// ==========================================
// Boolean
// ==========================================
const bool = (_opts: EncoderOptions) => () => (c: WriteCursor, v: boolean) => {
  c.view.setUint8(c.pos, v ? 1 : 0)
  c.pos += 1
}

// ==========================================
// 8-Bit
// ==========================================
const i8 = (opts: EncoderOptions) => () => (c: WriteCursor, v: number) => {
  if (opts.strictRange && (v < -128 || v > 127)) fail(ErrorCode.OVERFLOW, `Value ${v} out of range for i8`)
  c.view.setInt8(c.pos, v)
  c.pos += 1
}

const u8 = (opts: EncoderOptions) => () => (c: WriteCursor, v: number) => {
  if (opts.strictRange && (v < 0 || v > 255)) fail(ErrorCode.OVERFLOW, `Value ${v} out of range for u8`)
  c.view.setUint8(c.pos, v)
  c.pos += 1
}

// ==========================================
// 16-Bit
// ==========================================

const i16 = (opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    if (opts.strictRange && (v < -32768 || v > 32767)) throw new Error(`Value ${v} out of range for i16`)
    c.view.setInt16(c.pos, v, le)
    c.pos += 2
  }
}

const u16 = (opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    if (opts.strictRange && (v < 0 || v > 65535)) throw new Error(`Value ${v} out of range for u16`)
    c.view.setUint16(c.pos, v, le)
    c.pos += 2
  }
}

const f16 = (_opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setFloat16(c.pos, v, le)
    c.pos += 2
  }
}

// ==========================================
// 32-Bit
// ==========================================

const i32 = (opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    if (opts.strictRange && (v < -2147483648 || v > 2147483647)) throw new Error(`Value ${v} out of range for i32`)
    c.view.setInt32(c.pos, v, le)
    c.pos += 4
  }
}

const u32 = (opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    if (opts.strictRange && (v < 0 || v > 4294967295)) throw new Error(`Value ${v} out of range for u32`)
    c.view.setUint32(c.pos, v, le)
    c.pos += 4
  }
}

const f32 = (_opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setFloat32(c.pos, v, le)
    c.pos += 4
  }
}

// ==========================================
// 64-Bit
// ==========================================

const i64 = (_opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: bigint) => {
    c.view.setBigInt64(c.pos, v, le)
    c.pos += 8
  }
}

const u64 = (_opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: bigint) => {
    c.view.setBigUint64(c.pos, v, le)
    c.pos += 8
  }
}

const f64 = (_opts: EncoderOptions, le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setFloat64(c.pos, v, le)
    c.pos += 8
  }
}
// ==========================================
// VarInt
// ==========================================

const varint = (_opts: EncoderOptions) => () => (c: WriteCursor, v: number) => {
  if (v < 0) throw new Error(`VarInt must be non-negative, got ${v}`)
  while (v > 127) {
    c.view.setUint8(c.pos, (v & 127) | 128)
    c.pos += 1
    v = Math.floor(v / 128)
  }
  c.view.setUint8(c.pos, v)
  c.pos += 1
}

// ==========================================
// String
// ==========================================

const str = (encoder: TextEncoder) => () => (c: WriteCursor, v: string) => {
  const encoded = encoder.encode(v)
  c.view.setUint32(c.pos, encoded.length, false) // BE
  c.pos += 4
  c.buf.set(encoded, c.pos)
  c.pos += encoded.length
}

// ==========================================
// Bytes
// ==========================================

const bytes = () => () => (c: WriteCursor, v: Uint8Array) => {
  c.view.setUint32(c.pos, v.byteLength, false) // BE
  c.pos += 4
  c.buf.set(v, c.pos)
  c.pos += v.byteLength
}

// ==========================================
// List
// ==========================================

const list = (opts: EncoderOptions) => (inner: (c: WriteCursor, v: any) => void, listOpts?: ListOptions) => {
  const writeLength = listOpts?.varint ? varint(opts)() : u32(opts)
  if (opts.debug) {
    return (c: WriteCursor, value: any[]) => {
      const len = value.length
      writeLength(c, len)
      for (let i = 0; i < len; i++) {
        ctx(i, () => inner(c, value[i]))
      }
    }
  }
  return (c: WriteCursor, value: any[]) => {
    const len = value.length
    writeLength(c, len)
    for (let i = 0; i < len; i++) inner(c, value[i])
  }
}

// ==========================================
// Struct
// ==========================================
const struct = (opts: EncoderOptions) => (shape: Record<string, (c: WriteCursor, v: any) => void>) => {
  const fields = Object.keys(shape).map((key) => [key, shape[key]] as const)
  if (opts.debug) {
    return (c: WriteCursor, value: any) => {
      for (let i = 0; i < fields.length; i++) {
        const field = fields[i]!
        ctx(field[0], () => field[1]!(c, value[field[0]!]))
      }
    }
  }
  return (c: WriteCursor, value: any) => {
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i]!
      field[1]!(c, value[field[0]!])
    }
  }
}

// ==========================================
// Tuple
// ==========================================
const tuple = (opts: EncoderOptions) => (items: ((c: WriteCursor, v: any) => void)[]) => {
  if (opts.debug) {
    return (c: WriteCursor, value: any[]) => {
      for (let i = 0; i < items.length; i++) {
        ctx(i, () => items[i]!(c, value[i]))
      }
    }
  }
  return (c: WriteCursor, value: any[]) => {
    for (let i = 0; i < items.length; i++) {
      items[i]!(c, value[i])
    }
  }
}
