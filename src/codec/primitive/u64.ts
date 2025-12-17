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

export const u64wr = (le?: boolean) => viewReader<bigint>('getBigUint64', U64_S, undefined, le)
export const u64ww = (le?: boolean) => viewWriter<bigint>('setBigUint64', U64_S, le)

export const u64jwr = (le?: boolean) => jitViewReader('getBigUint64', U64_S, undefined, le)
export const u64jww = (le?: boolean) => jitViewWriter('setBigUint64', U64_S, le)

export const u64nr = (le?: boolean) => bufferReader<bigint>(le ? 'readBigUint64LE' : 'readBigUint64BE', U64_S)
export const u64nw = (le?: boolean) => bufferWriter<bigint>(le ? 'writeBigUint64LE' : 'writeBigUint64BE', U64_S)

export const u64jnr = (le?: boolean) => jitBufferReader(le ? 'readBigUint64LE' : 'readBigUint64BE', U64_S)
export const u64jnw = (le?: boolean) => jitBufferWriter(le ? 'writeBigUint64LE' : 'writeBigUint64BE', U64_S)
