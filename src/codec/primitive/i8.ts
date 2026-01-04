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

export const i8_web_reader = () => viewReader('getInt8', I8_S, RANGE)
export const i8_web_writer = () => viewWriter('setInt8', I8_S)

export const i8_web_jit_reader = () => jitBitwiseReader(I8_S, false, true, RANGE)
export const i8_web_jit_writer = () => jitBitwiseWriter(I8_S, false)

export const i8_node_reader = () => bufferReader('readInt8', I8_S, RANGE)
export const i8_node_writer = () => bufferWriter('writeInt8', I8_S)

export const i8_node_jit_reader = i8_web_jit_reader
export const i8_node_jit_writer = i8_web_jit_writer
