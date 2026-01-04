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

export const u8_web_reader = () => viewReader('getUint8', U8_S, RANGE)
export const u8_web_writer = () => viewWriter('setUint8', U8_S)

export const u8_web_jit_reader = () => jitBitwiseReader(U8_S, false, false, RANGE)
export const u8_web_jit_writer = () => jitBitwiseWriter(U8_S, false)

export const u8_node_reader = () => bufferReader('readUint8', U8_S, RANGE)
export const u8_node_writer = () => bufferWriter('writeUint8', U8_S)

export const u8_node_jit_reader = u8_web_jit_reader
export const u8_node_jit_writer = u8_web_jit_writer
