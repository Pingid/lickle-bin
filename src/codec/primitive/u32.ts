import {
  bufferReader,
  bufferWriter,
  jitBitwiseReader,
  jitBitwiseWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

const RANGE = [0, 4294967295] as const
export const U32_S = 4

export const u32wr = (le?: boolean) => viewReader('getUint32', U32_S, RANGE, le)
export const u32ww = (le?: boolean) => viewWriter('setUint32', U32_S, le)

export const u32jwr = (le?: boolean) => jitBitwiseReader(U32_S, le, false, RANGE)
export const u32jww = (le?: boolean) => jitBitwiseWriter(U32_S, le)

export const u32nr = (le?: boolean) => bufferReader(le ? 'readUint32LE' : 'readUint32BE', U32_S, RANGE)
export const u32nw = (le?: boolean) => bufferWriter(le ? 'writeUint32LE' : 'writeUint32BE', U32_S)

export const u32jnr = u32jwr
export const u32jnw = u32jww
