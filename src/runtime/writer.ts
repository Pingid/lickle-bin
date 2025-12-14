import { Backend, EncoderOptions, Kernel } from '../backend.js'
import { DEFAULT_ENCODER_OPTIONS } from '../backend.js'
import { WriteCursor } from '../types.js'

interface RuntimeKernel extends Kernel {
  Num: number
  BigNum: bigint
  Str: string
  Bytes: Uint8Array
  Bool: boolean
  Buffer: Uint8Array<ArrayBufferLike>
}

export const createWriter = (options?: EncoderOptions): Backend<WriteCursor, 'write', RuntimeKernel> => {
  const opts = { ...DEFAULT_ENCODER_OPTIONS, ...options }
  const ENC = new TextEncoder()

  return {
    mode: 'write',
    bool: bool,
    i8: i8,
    u8: u8,

    i16: i16,
    u16: u16,
    f16: f16,

    i32: i32,
    u32: u32,
    f32: f32,

    i64: i64,
    u64: u64,
    f64: f64,

    str: str(ENC),

    struct: (shape) => {
      const fields = Object.keys(shape).map((key) => [key, shape[key]] as const)
      return (c, value: any) => {
        for (let i = 0; i < fields.length; i++) {
          const field = fields[i]!
          field[1]!(c, value[field[0]!])
        }
      }
    },

    list: (inner) => {
      const writeLength = u32()
      return (c, value: any[]) => {
        const len = value.length
        writeLength(c, len)
        for (let i = 0; i < len; i++) {
          inner(c, value[i])
        }
      }
    },
    wrap:
      (fn) =>
      (val: any, buf: Uint8Array, offset = 0) => {
        const ctx = {
          buf,
          view: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
          pos: offset,
        }
        fn(ctx, val)
        return ctx.pos
      },
  }
}

// ==========================================
// Boolean
// ==========================================
const bool = () => (c: WriteCursor, v: boolean) => {
  c.view.setUint8(c.pos, v ? 1 : 0)
  c.pos += 1
}

// ==========================================
// 8-Bit
// ==========================================
const i8 = () => (c: WriteCursor, v: number) => {
  c.view.setInt8(c.pos, v)
  c.pos += 1
}

const u8 = () => (c: WriteCursor, v: number) => {
  c.view.setUint8(c.pos, v)
  c.pos += 1
}

// ==========================================
// 16-Bit
// ==========================================

const i16 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setInt16(c.pos, v, le)
    c.pos += 2
  }
}

const u16 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setUint16(c.pos, v, le)
    c.pos += 2
  }
}

const f16 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setFloat16(c.pos, v, le)
    c.pos += 2
  }
}

// ==========================================
// 32-Bit
// ==========================================

const i32 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setInt32(c.pos, v, le)
    c.pos += 4
  }
}

const u32 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setUint32(c.pos, v, le)
    c.pos += 4
  }
}

const f32 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setFloat32(c.pos, v, le)
    c.pos += 4
  }
}

// ==========================================
// 64-Bit
// ==========================================

const i64 = (le?: boolean) => {
  return (c: WriteCursor, v: bigint) => {
    c.view.setBigInt64(c.pos, v, le)
    c.pos += 8
  }
}

const u64 = (le?: boolean) => {
  return (c: WriteCursor, v: bigint) => {
    c.view.setBigUint64(c.pos, v, le)
    c.pos += 8
  }
}

const f64 = (le?: boolean) => {
  return (c: WriteCursor, v: number) => {
    c.view.setFloat64(c.pos, v, le)
    c.pos += 8
  }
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
