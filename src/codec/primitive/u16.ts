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

export const u16_web_reader = (le?: boolean) => viewReader('getUint16', U16_S, RANGE, le)
export const u16_web_writer = (le?: boolean) => viewWriter('setUint16', U16_S, le)

export const u16_web_jit_reader = (le?: boolean) => jitBitwiseReader(U16_S, le, false, RANGE)
export const u16_web_jit_writer = (le?: boolean) => jitBitwiseWriter(U16_S, le)

export const u16_node_reader = (le?: boolean) => bufferReader(le ? 'readUint16LE' : 'readUint16BE', U16_S, RANGE)
export const u16_node_writer = (le?: boolean) => bufferWriter(le ? 'writeUint16LE' : 'writeUint16BE', U16_S)

export const u16_node_jit_reader = u16_web_jit_reader
export const u16_node_jit_writer = u16_web_jit_writer
