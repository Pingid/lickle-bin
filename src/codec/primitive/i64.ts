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

export const I64_S = 8

export const i64_web_reader = (le?: boolean) => viewReader<bigint>('getBigInt64', I64_S, undefined, le)
export const i64_web_writer = (le?: boolean) => viewWriter<bigint>('setBigInt64', I64_S, le)

export const i64_web_jit_reader = (le?: boolean) => jitViewReader('getBigInt64', I64_S, undefined, le)
export const i64_web_jit_writer = (le?: boolean) => jitViewWriter('setBigInt64', I64_S, le)

export const i64_node_reader = (le?: boolean) => bufferReader<bigint>(le ? 'readBigInt64LE' : 'readBigInt64BE', I64_S)
export const i64_node_writer = (le?: boolean) => bufferWriter<bigint>(le ? 'writeBigInt64LE' : 'writeBigInt64BE', I64_S)

export const i64_node_jit_reader = (le?: boolean) => jitBufferReader(le ? 'readBigInt64LE' : 'readBigInt64BE', I64_S)
export const i64_node_jit_writer = (le?: boolean) => jitBufferWriter(le ? 'writeBigInt64LE' : 'writeBigInt64BE', I64_S)
