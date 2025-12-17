import {
  bufferReader,
  bufferWriter,
  jitBitwiseReader,
  jitBitwiseWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

const RANGE = [0, 65535] as const
export const U16_S = 2

export const u16wr = (le?: boolean) => viewReader('getUint16', U16_S, RANGE, le)
export const u16ww = (le?: boolean) => viewWriter('setUint16', U16_S, le)

export const u16jwr = (le?: boolean) => jitBitwiseReader(U16_S, le, false, RANGE)
export const u16jww = (le?: boolean) => jitBitwiseWriter(U16_S, le)

export const u16nr = (le?: boolean) => bufferReader(le ? 'readUint16LE' : 'readUint16BE', U16_S, RANGE)
export const u16nw = (le?: boolean) => bufferWriter(le ? 'writeUint16LE' : 'writeUint16BE', U16_S)

export const u16jnr = u16jwr
export const u16jnw = u16jww
