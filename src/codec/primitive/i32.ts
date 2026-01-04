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

export const i32_web_reader = (le?: boolean) => viewReader('getInt32', I32_S, RANGE, le)
export const i32_web_writer = (le?: boolean) => viewWriter('setInt32', I32_S, le)

export const i32_web_jit_reader = (le?: boolean) => jitBitwiseReader(I32_S, le, true, RANGE)
export const i32_web_jit_writer = (le?: boolean) => jitBitwiseWriter(I32_S, le)

export const i32_node_reader = (le?: boolean) => bufferReader(le ? 'readInt32LE' : 'readInt32BE', I32_S, RANGE)
export const i32_node_writer = (le?: boolean) => bufferWriter(le ? 'writeInt32LE' : 'writeInt32BE', I32_S)

export const i32_node_jit_reader = i32_web_jit_reader
export const i32_node_jit_writer = i32_web_jit_writer
