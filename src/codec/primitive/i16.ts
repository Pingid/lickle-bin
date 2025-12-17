import {
  bufferReader,
  bufferWriter,
  jitBitwiseReader,
  jitBitwiseWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

const RANGE = [-32768, 32767] as const
export const I16_S = 2

export const i16wr = (le?: boolean) => viewReader('getInt16', I16_S, RANGE, le)
export const i16ww = (le?: boolean) => viewWriter('setInt16', I16_S, le)

export const i16jwr = (le?: boolean) => jitBitwiseReader(I16_S, le, true, RANGE)
export const i16jww = (le?: boolean) => jitBitwiseWriter(I16_S, le)

export const i16nr = (le?: boolean) => bufferReader(le ? 'readInt16LE' : 'readInt16BE', I16_S, RANGE)
export const i16nw = (le?: boolean) => bufferWriter(le ? 'writeInt16LE' : 'writeInt16BE', I16_S)

export const i16jnr = i16jwr
export const i16jnw = i16jww
