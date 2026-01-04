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

export const u32_web_reader = (le?: boolean) => viewReader('getUint32', U32_S, RANGE, le)
export const u32_web_writer = (le?: boolean) => viewWriter('setUint32', U32_S, le)

export const u32_web_jit_reader = (le?: boolean) => jitBitwiseReader(U32_S, le, false, RANGE)
export const u32_web_jit_writer = (le?: boolean) => jitBitwiseWriter(U32_S, le)

export const u32_node_reader = (le?: boolean) => bufferReader(le ? 'readUint32LE' : 'readUint32BE', U32_S, RANGE)
export const u32_node_writer = (le?: boolean) => bufferWriter(le ? 'writeUint32LE' : 'writeUint32BE', U32_S)

export const u32_node_jit_reader = u32_web_jit_reader
export const u32_node_jit_writer = u32_web_jit_writer
