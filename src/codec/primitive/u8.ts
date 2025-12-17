import {
  bufferReader,
  bufferWriter,
  jitBitwiseReader,
  jitBitwiseWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

const RANGE = [0, 255] as const
export const U8_S = 1

export const u8wr = () => viewReader('getUint8', U8_S, RANGE)
export const u8ww = () => viewWriter('setUint8', U8_S)

export const u8jwr = () => jitBitwiseReader(U8_S, false, false, RANGE)
export const u8jww = () => jitBitwiseWriter(U8_S, false)

export const u8nr = () => bufferReader('readUint8', U8_S, RANGE)
export const u8nw = () => bufferWriter('writeUint8', U8_S)

export const u8jnr = u8jwr
export const u8jnw = u8jww
