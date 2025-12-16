import { CompileOptions, Cursor, FixedSize, JitCoder } from '../../types.js'
import { ErrorCode, fail } from '../../error.js'
import { Ref } from '../../jit/lib.js'

export const i8 = (): FixedSize<number> =>
  createCodec({
    name: 'i8',
    size: 1,
    jit: () => bitwise(1, false, true),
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
    jit: () => bitwise(1, false, false),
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
    jit: () => bitwise(2, le, true),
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
    jit: () => bitwise(2, le, false),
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
    jit: () => scratch(2, 'Float16', le),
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
    jit: () => bitwise(4, le, true),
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
    jit: () => bitwise(4, le, false),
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
    jit: (opts) => (opts.target === 'node' ? node(4, 'Float', le) : scratch(4, 'Float32', le)),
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
    jit: (opts) => (opts.target === 'node' ? node(8, 'BigInt64', le) : scratch(8, 'BigInt64', le)),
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
    jit: (opts) => (opts.target === 'node' ? node(8, 'BigUInt64', le) : scratch(8, 'BigUint64', le)),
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
    jit: (opts) => (opts.target === 'node' ? node(8, 'Double', le) : scratch(8, 'Float64', le)),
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

// Helper to create the codec structure
const createCodec = <T extends number | bigint>(opts: {
  name: string
  size: number
  jit: (opts: CompileOptions) => JitCoder<T>
  range?: [number | bigint, number | bigint]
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
      const impl = jit(opts)

      // Wrap with range check if needed
      if (opts.strictRange && range) {
        return {
          ...impl,
          write: (ctx, val) => {
            const { b } = ctx
            b.if(b.lt<bigint | number>(val, range[0]), () => b.throw(`Value out of range for ${name}`))
            b.if(b.gt<bigint | number>(val, range[1]), () => b.throw(`Value out of range for ${name}`))
            impl.write(ctx, val)
          },
        }
      }
      return impl
    },
  }
}

// JIT Strategies

const bitwise = (size: number, le: boolean, signed: boolean): JitCoder<number> => ({
  size: ({ b }) => b.literal(size),
  write: ({ c, b }, v) => {
    for (let i = 0; i < size; i++) {
      const shift = le ? i * 8 : (size - 1 - i) * 8
      const val = shift === 0 ? v : b.shr(v, shift)
      const idx = i === 0 ? c.pos : b.add(c.pos, i)
      b.assign(b.at(c.buf, idx), val)
    }
    c.increment(size)
  },
  read: ({ c, b }) => {
    const parts: Ref<number>[] = []
    for (let i = 0; i < size; i++) {
      const shift = le ? i * 8 : (size - 1 - i) * 8
      const idx = i === 0 ? c.pos : b.add(c.pos, i)
      const byteVal = b.at(c.buf, idx)
      const part = shift === 0 ? byteVal : b.shl(byteVal, shift)
      parts.push(part)
    }

    // Combine parts with OR
    let expr = parts[0]!
    for (let i = 1; i < parts.length; i++) {
      expr = b.or(expr, parts[i]!)
    }

    if (signed) {
      const bitDiff = 32 - size * 8
      if (bitDiff > 0) {
        // Sign extension: (x << bitDiff) >> bitDiff
        expr = b.ushr(b.shl(expr, bitDiff), bitDiff)
      }
    } else {
      // Unsigned: x >>> 0
      expr = b.shr(expr, 0)
    }

    const val = b.def('val', expr)
    c.increment(size)
    return val
  },
})

const scratch = <T extends number | bigint>(bytes: number, suffix: string, le: boolean): JitCoder<T> => ({
  size: ({ b }) => b.literal(bytes),
  write: ({ c, b }, v) => {
    const sArr = c.use('scratchBuf')
    const sView = c.use('scratchView')

    // sView.setSuffix(0, v, le)
    b.exec(b.callMethod(sView, `set${suffix}` as any, b.literal(0), v, b.literal(le)))

    for (let i = 0; i < bytes; i++) {
      // c.buf[c.pos + i] = sArr[i]
      b.assign(b.at(c.buf, b.add(c.pos, i)), b.at(sArr, i))
    }
    c.increment(bytes)
  },
  read: ({ c, b }) => {
    const sArr = c.use('scratchBuf')
    const sView = c.use('scratchView')

    for (let i = 0; i < bytes; i++) {
      // sArr[i] = c.buf[c.pos + i]
      b.assign(b.at(sArr, i), b.at(c.buf, b.add(c.pos, i)))
    }

    const val = b.callMethod<DataView, any>(sView, `get${suffix}` as any, b.literal(0), b.literal(le))
    const v = b.def('v', val as Ref<T>)
    c.increment(bytes)
    return v
  },
})

const node = <T extends number | bigint>(bytes: number, suffix: string, le?: boolean): JitCoder<T> => ({
  size: ({ b }) => b.literal(bytes),
  write: ({ c, b }, v) => {
    let method = `write${suffix}`
    if (le !== undefined) method += le ? 'LE' : 'BE'
    // c.buf.method(v, c.pos)
    b.exec(b.callMethod(c.buf as unknown as Ref<Buffer>, method as any, v, c.pos))
    c.increment(bytes)
  },
  read: ({ c, b }) => {
    let method = `read${suffix}`
    if (le !== undefined) method += le ? 'LE' : 'BE'
    const val = b.callMethod(c.buf as unknown as Ref<Buffer>, method as any, c.pos)
    const v = b.def('v', val as Ref<T>)
    c.increment(bytes)
    return v
  },
})
