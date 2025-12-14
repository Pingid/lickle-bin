import { Backend, Kernel } from '../backend.js'
import { utf8Length, varintLength } from '../utils.js'

interface RuntimeKernel extends Kernel {
  Num: number
  BigNum: bigint
  Str: string
  Bytes: Uint8Array
  Bool: boolean
  Buffer: Uint8Array
}

export const createSizer = (): Backend<void, 'size', RuntimeKernel> => {
  return {
    mode: 'size',
    bool: () => () => 1,
    i8: () => () => 1,
    u8: () => () => 1,
    i16: () => () => 2,
    u16: () => () => 2,
    f16: () => () => 2,
    i32: () => () => 4,
    u32: () => () => 4,
    f32: () => () => 4,
    i64: () => () => 8,
    u64: () => () => 8,
    f64: () => () => 8,
    varint: () => (_c, val) => varintLength(val),
    str: () => (_c, val) => 4 + utf8Length(val),
    bytes: () => (_c, val) => 4 + val.byteLength,
    struct: (shape) => {
      const fields = Object.entries(shape)
      return (_c, val) => {
        let sum = 0
        for (const [key, fn] of fields) {
          sum += fn(undefined, val[key])
        }
        return sum
      }
    },
    tuple: (items) => (_c, val) => {
      let sum = 0
      for (let i = 0; i < items.length; i++) {
        sum += items[i]!(undefined, val[i])
      }
      return sum
    },
    list: (inner, opts) => (_c, val: unknown[]) => {
      let sum = opts?.varint ? varintLength(val.length) : 4 // Length prefix
      for (const item of val) {
        sum += inner(undefined, item)
      }
      return sum
    },
    wrap: (fn) => (val) => fn(undefined, val),
  }
}
