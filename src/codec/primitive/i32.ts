import {
  bufferReader,
  bufferWriter,
  jitBitwiseReader,
  jitBitwiseWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

const RANGE = [-2147483648, 2147483647] as const
export const I32_S = 4

export const i32wr = (le?: boolean) => viewReader('getInt32', I32_S, RANGE, le)
export const i32ww = (le?: boolean) => viewWriter('setInt32', I32_S, le)

export const i32jwr = (le?: boolean) => jitBitwiseReader(I32_S, le, true, RANGE)
export const i32jww = (le?: boolean) => jitBitwiseWriter(I32_S, le)

export const i32nr = (le?: boolean) => bufferReader(le ? 'readInt32LE' : 'readInt32BE', I32_S, RANGE)
export const i32nw = (le?: boolean) => bufferWriter(le ? 'writeInt32LE' : 'writeInt32BE', I32_S)

export const i32jnr = i32jwr
export const i32jnw = i32jww
