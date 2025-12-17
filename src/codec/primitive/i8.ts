import {
  bufferReader,
  bufferWriter,
  jitBitwiseReader,
  jitBitwiseWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

const RANGE = [-128, 127] as const
export const I8_S = 1

export const i8wr = () => viewReader('getInt8', I8_S, RANGE)
export const i8ww = () => viewWriter('setInt8', I8_S)

export const i8jwr = () => jitBitwiseReader(I8_S, false, true, RANGE)
export const i8jww = () => jitBitwiseWriter(I8_S, false)

export const i8nr = () => bufferReader('readInt8', I8_S, RANGE)
export const i8nw = () => bufferWriter('writeInt8', I8_S)

export const i8jnr = i8jwr
export const i8jnw = i8jww
