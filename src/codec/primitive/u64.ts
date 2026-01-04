import {
  bufferReader,
  bufferWriter,
  jitBufferReader,
  jitBufferWriter,
  jitViewReader,
  jitViewWriter,
  viewReader,
  viewWriter,
} from '../helpers/index.js'

export const U64_S = 8

export const u64_web_reader = (le?: boolean) => viewReader<bigint>('getBigUint64', U64_S, undefined, le)
export const u64_web_writer = (le?: boolean) => viewWriter<bigint>('setBigUint64', U64_S, le)

export const u64_web_jit_reader = (le?: boolean) => jitViewReader('getBigUint64', U64_S, undefined, le)
export const u64_web_jit_writer = (le?: boolean) => jitViewWriter('setBigUint64', U64_S, le)

export const u64_node_reader = (le?: boolean) => bufferReader<bigint>(le ? 'readBigUint64LE' : 'readBigUint64BE', U64_S)
export const u64_node_writer = (le?: boolean) =>
  bufferWriter<bigint>(le ? 'writeBigUint64LE' : 'writeBigUint64BE', U64_S)

export const u64_node_jit_reader = (le?: boolean) => jitBufferReader(le ? 'readBigUint64LE' : 'readBigUint64BE', U64_S)
export const u64_node_jit_writer = (le?: boolean) =>
  jitBufferWriter(le ? 'writeBigUint64LE' : 'writeBigUint64BE', U64_S)
