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

export const i16_web_reader = (le?: boolean) => viewReader('getInt16', I16_S, RANGE, le)
export const i16_web_writer = (le?: boolean) => viewWriter('setInt16', I16_S, le)

export const i16_web_jit_reader = (le?: boolean) => jitBitwiseReader(I16_S, le, true, RANGE)
export const i16_web_jit_writer = (le?: boolean) => jitBitwiseWriter(I16_S, le)

export const i16_node_reader = (le?: boolean) => bufferReader(le ? 'readInt16LE' : 'readInt16BE', I16_S, RANGE)
export const i16_node_writer = (le?: boolean) => bufferWriter(le ? 'writeInt16LE' : 'writeInt16BE', I16_S)

export const i16_node_jit_reader = i16_web_jit_reader
export const i16_node_jit_writer = i16_web_jit_writer
