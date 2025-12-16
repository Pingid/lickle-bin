import { CompileOptions, Cursor, FixedSize } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'
import { JitContext } from '../../jit.js'

export const i8 = (): FixedSize<number> =>
  createCodec({
    name: 'i8',
    size: 1,
    jit: new BitwiseJit(1, false, true),
    range: [-128, 127],
    buffer: {
      enc: (_opts) => (c, v) => {
        c.buffer.writeInt8(v, c.pos)
        c.pos += 1
      },
      dec: (_opts) => (c) => {
        const v = c.buffer.readInt8(c.pos)
        c.pos += 1
        return v
      },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setInt8(c.pos, v)
        c.pos += 1
      },
      dec: (_opts) => (c) => {
        const v = c.view.getInt8(c.pos)
        c.pos += 1
        return v
      },
    },
  })

export const u8 = (): FixedSize<number> =>
  createCodec({
    name: 'u8',
    size: 1,
    jit: new BitwiseJit(1, false, false),
    range: [0, 255],
    buffer: {
      enc: (_opts) => (c, v) => {
        c.buffer.writeUInt8(v, c.pos)
        c.pos += 1
      },
      dec: (_opts) => (c) => {
        const v = c.buffer.readUInt8(c.pos)
        c.pos += 1
        return v
      },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setUint8(c.pos, v)
        c.pos += 1
      },
      dec: (_opts) => (c) => {
        const v = c.view.getUint8(c.pos)
        c.pos += 1
        return v
      },
    },
  })

export const i16 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `i16${le ? 'le' : 'be'}`,
    size: 2,
    jit: new BitwiseJit(2, le, true),
    range: [-32768, 32767],
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeInt16LE(v, c.pos)
              c.pos += 2
            }
          : (c, v) => {
              c.buffer.writeInt16BE(v, c.pos)
              c.pos += 2
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readInt16LE(c.pos)
              c.pos += 2
              return v
            }
          : (c) => {
              const v = c.buffer.readInt16BE(c.pos)
              c.pos += 2
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setInt16(c.pos, v, le)
        c.pos += 2
      },
      dec: (_opts) => (c) => {
        const v = c.view.getInt16(c.pos, le)
        c.pos += 2
        return v
      },
    },
  })
}

export const u16 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `u16${le ? 'le' : 'be'}`,
    size: 2,
    jit: new BitwiseJit(2, le, false),
    range: [0, 65535],
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeUInt16LE(v, c.pos)
              c.pos += 2
            }
          : (c, v) => {
              c.buffer.writeUInt16BE(v, c.pos)
              c.pos += 2
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readUInt16LE(c.pos)
              c.pos += 2
              return v
            }
          : (c) => {
              const v = c.buffer.readUInt16BE(c.pos)
              c.pos += 2
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setUint16(c.pos, v, le)
        c.pos += 2
      },
      dec: (_opts) => (c) => {
        const v = c.view.getUint16(c.pos, le)
        c.pos += 2
        return v
      },
    },
  })
}

export const f16 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `f16${le ? 'le' : 'be'}`,
    size: 2,
    jit: new ScratchJit(2, 'Float16', le),
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setFloat16(c.pos, v, le)
        c.pos += 2
      },
      dec: (_opts) => (c) => {
        const v = c.view.getFloat16(c.pos, le)
        c.pos += 2
        return v
      },
    },
  })
}

export const i32 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `i32${le ? 'le' : 'be'}`,
    size: 4,
    jit: new BitwiseJit(4, le, true),
    range: [-2147483648, 2147483647],
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeInt32LE(v, c.pos)
              c.pos += 4
            }
          : (c, v) => {
              c.buffer.writeInt32BE(v, c.pos)
              c.pos += 4
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readInt32LE(c.pos)
              c.pos += 4
              return v
            }
          : (c) => {
              const v = c.buffer.readInt32BE(c.pos)
              c.pos += 4
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setInt32(c.pos, v, le)
        c.pos += 4
      },
      dec: (_opts) => (c) => {
        const v = c.view.getInt32(c.pos, le)
        c.pos += 4
        return v
      },
    },
  })
}

export const u32 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `u32${le ? 'le' : 'be'}`,
    size: 4,
    jit: new BitwiseJit(4, le, false),
    range: [0, 4294967295],
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeUInt32LE(v, c.pos)
              c.pos += 4
            }
          : (c, v) => {
              c.buffer.writeUInt32BE(v, c.pos)
              c.pos += 4
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readUInt32LE(c.pos)
              c.pos += 4
              return v
            }
          : (c) => {
              const v = c.buffer.readUInt32BE(c.pos)
              c.pos += 4
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setUint32(c.pos, v, le)
        c.pos += 4
      },
      dec: (_opts) => (c) => {
        const v = c.view.getUint32(c.pos, le)
        c.pos += 4
        return v
      },
    },
  })
}

export const f32 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `f32${le ? 'le' : 'be'}`,
    size: 4,
    jit: (opts) => (opts.target === 'node' ? new NodeJit(4, 'Float', le) : new ScratchJit(4, 'Float32', le)),
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeFloatLE(v, c.pos)
              c.pos += 4
            }
          : (c, v) => {
              c.buffer.writeFloatBE(v, c.pos)
              c.pos += 4
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readFloatLE(c.pos)
              c.pos += 4
              return v
            }
          : (c) => {
              const v = c.buffer.readFloatBE(c.pos)
              c.pos += 4
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setFloat32(c.pos, v, le)
        c.pos += 4
      },
      dec: (_opts) => (c) => {
        const v = c.view.getFloat32(c.pos, le)
        c.pos += 4
        return v
      },
    },
  })
}

export const i64 = (opts?: { le?: boolean }): FixedSize<bigint> => {
  const le = !!opts?.le
  return createCodec({
    name: `i64${le ? 'le' : 'be'}`,
    size: 8,
    jit: (opts) => (opts.target === 'node' ? new NodeJit(8, 'BigInt64', le) : new ScratchJit(8, 'BigInt64', le)),
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeBigInt64LE(v, c.pos)
              c.pos += 8
            }
          : (c, v) => {
              c.buffer.writeBigInt64BE(v, c.pos)
              c.pos += 8
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readBigInt64LE(c.pos)
              c.pos += 8
              return v
            }
          : (c) => {
              const v = c.buffer.readBigInt64BE(c.pos)
              c.pos += 8
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setBigInt64(c.pos, v, le)
        c.pos += 8
      },
      dec: (_opts) => (c) => {
        const v = c.view.getBigInt64(c.pos, le)
        c.pos += 8
        return v
      },
    },
  })
}

export const u64 = (opts?: { le?: boolean }): FixedSize<bigint> => {
  const le = !!opts?.le
  return createCodec({
    name: `u64${le ? 'le' : 'be'}`,
    size: 8,
    jit: (opts) => (opts.target === 'node' ? new NodeJit(8, 'BigUInt64', le) : new ScratchJit(8, 'BigUint64', le)),
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeBigUInt64LE(v, c.pos)
              c.pos += 8
            }
          : (c, v) => {
              c.buffer.writeBigUInt64BE(v, c.pos)
              c.pos += 8
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readBigUInt64LE(c.pos)
              c.pos += 8
              return v
            }
          : (c) => {
              const v = c.buffer.readBigUint64BE(c.pos)
              c.pos += 8
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setBigUint64(c.pos, v, le)
        c.pos += 8
      },
      dec: (_opts) => (c) => {
        const v = c.view.getBigUint64(c.pos, le)
        c.pos += 8
        return v
      },
    },
  })
}

export const f64 = (opts?: { le?: boolean }): FixedSize<number> => {
  const le = !!opts?.le
  return createCodec({
    name: `f64${le ? 'le' : 'be'}`,
    size: 8,
    jit: (opts) => (opts.target === 'node' ? new NodeJit(8, 'Double', le) : new ScratchJit(8, 'Float64', le)),
    buffer: {
      enc: (_opts) =>
        le
          ? (c, v) => {
              c.buffer.writeDoubleLE(v, c.pos)
              c.pos += 8
            }
          : (c, v) => {
              c.buffer.writeDoubleBE(v, c.pos)
              c.pos += 8
            },
      dec: (_opts) =>
        le
          ? (c) => {
              const v = c.buffer.readDoubleLE(c.pos)
              c.pos += 8
              return v
            }
          : (c) => {
              const v = c.buffer.readDoubleBE(c.pos)
              c.pos += 8
              return v
            },
    },
    view: {
      enc: (_opts) => (c, v) => {
        c.view.setFloat64(c.pos, v, le)
        c.pos += 8
      },
      dec: (_opts) => (c) => {
        const v = c.view.getFloat64(c.pos, le)
        c.pos += 8
        return v
      },
    },
  })
}

// ===========================================
// Helpers
// ===========================================

const createCodec = <T extends number | bigint>(opts: {
  name: string
  size: number
  jit: JitStrategy | ((opts: CompileOptions) => JitStrategy)
  range?: [number, number]
  buffer?: {
    enc: (opts: CompileOptions) => (c: Cursor, v: T) => void
    dec: (opts: CompileOptions) => (c: Cursor) => T
  }
  view?: {
    enc: (opts: CompileOptions) => (c: Cursor, v: T) => void
    dec: (opts: CompileOptions) => (c: Cursor) => T
  }
}): FixedSize<T> => {
  const { name, size, jit, range, buffer, view } = opts
  return {
    name,
    size,
    runtime: (opts: CompileOptions) => {
      let check: ((val: T) => void) | undefined
      if (opts.strictRange && range) {
        check = (val: T) => {
          if (val < range[0] || val > range[1]) {
            fail(ErrorCode.OVERFLOW, `Value ${val} out of range for ${name}`)
          }
        }
      }

      let write: (c: Cursor, val: T) => void
      let read: (c: Cursor) => T

      if (opts.target === 'node' && buffer?.enc) {
        const fn = buffer?.enc(opts)
        if (check) {
          write = (c: Cursor, val: T) => {
            check!(val)
            fn(c, val)
          }
        } else {
          write = fn
        }
      } else {
        if (!view?.enc) throw new Error(`No write implementation found for ${name} in target ${opts.target}`)
        const fn = view?.enc(opts)
        if (check) {
          write = (c: Cursor, val: T) => {
            check!(val)
            fn(c, val)
          }
        } else {
          write = fn
        }
      }

      if (opts.target === 'node' && buffer?.dec) {
        read = buffer?.dec(opts)
      } else {
        if (!view?.dec) throw new Error(`No read implementation found for ${name} in target ${opts.target}`)
        read = view?.dec(opts)
      }

      return {
        write,
        read,
        size: () => size,
      }
    },
    jit: (opts: CompileOptions) => {
      const strategy = typeof jit === 'function' ? jit(opts) : jit
      return {
        write: (c: JitContext, val: string) => {
          if (opts.strictRange && range) {
            const min = typeof range[0] === 'bigint' ? `${range[0]}n` : range[0]
            const max = typeof range[1] === 'bigint' ? `${range[1]}n` : range[1]
            c.check(`${val} < ${min} || ${val} > ${max}`, `Value out of range for ${name}`)
          }
          strategy.encode(c, val)
        },
        read: (c: JitContext) => {
          return strategy.decode(c)
        },
        size: () => `${size}`,
      }
    },
  }
}

// ===========================================
// 3. JIT Strategies
// ===========================================

interface JitStrategy {
  encode(c: JitContext, val: string): void
  decode(c: JitContext): string
}

/** Strategy for integers <= 32 bits using bitwise operations */
class BitwiseJit implements JitStrategy {
  constructor(
    private size: number,
    private le: boolean,
    private signed: boolean,
  ) {}

  encode(c: JitContext, v: string) {
    const { size, le } = this
    for (let i = 0; i < size; i++) {
      const shift = le ? i * 8 : (size - 1 - i) * 8
      const val = shift === 0 ? v : `(${v} >>> ${shift})`
      const idx = i === 0 ? c.pos : `${c.pos}+${i}`
      c.stmt`${c.buf}[${idx}] = ${val}`
    }
    c.advance(size)
  }

  decode(c: JitContext) {
    const { size, le, signed } = this
    const parts: string[] = []
    for (let i = 0; i < size; i++) {
      const shift = le ? i * 8 : (size - 1 - i) * 8
      const idx = i === 0 ? c.pos : `${c.pos}+${i}`
      const part = shift === 0 ? `${c.buf}[${idx}]` : `(${c.buf}[${idx}] << ${shift})`
      parts.push(part)
    }

    let expr = `(${parts.join(' | ')})`

    if (signed) {
      const bitDiff = 32 - size * 8
      if (bitDiff > 0) {
        expr = `(${expr} << ${bitDiff}) >> ${bitDiff}`
      }
    } else {
      expr = `${expr} >>> 0`
    }

    const v = c.def`${expr}`
    c.advance(size)
    return v
  }
}

/** Strategy for Floats and 64-bit Ints using Scratch Buffer */
class ScratchJit implements JitStrategy {
  constructor(
    private bytes: number,
    private suffix: string,
    private le: boolean,
  ) {}

  encode(c: JitContext, v: string) {
    const sArr = c.use('scratchBuf')
    const sView = c.use('scratchView')

    c.stmt`${sView}.set${this.suffix}(0, ${v}, ${this.le})`

    for (let i = 0; i < this.bytes; i++) {
      c.stmt`${c.buf}[${c.pos}+${i}] = ${sArr}[${i}]`
    }
    c.advance(this.bytes)
  }

  decode(c: JitContext) {
    const sArr = c.use('scratchBuf')
    const sView = c.use('scratchView')

    for (let i = 0; i < this.bytes; i++) {
      c.stmt`${sArr}[${i}] = ${c.buf}[${c.pos}+${i}]`
    }

    const v = c.def`${sView}.get${this.suffix}(0, ${this.le})`
    c.advance(this.bytes)
    return v
  }
}

class NodeJit implements JitStrategy {
  constructor(
    private bytes: number,
    private suffix: string,
    private le?: boolean,
  ) {}

  encode(c: JitContext, v: string) {
    let method = `write${this.suffix}`
    if (this.le !== undefined) method += this.le ? 'LE' : 'BE'
    c.stmt`${c.buf}.${method}(${v}, ${c.pos})`
    c.advance(this.bytes)
  }

  decode(c: JitContext) {
    let method = `read${this.suffix}`
    if (this.le !== undefined) method += this.le ? 'LE' : 'BE'
    const v = c.def`${c.buf}.${method}(${c.pos})`
    c.advance(this.bytes)
    return v
  }
}
