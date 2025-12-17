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

export const i64wr = (le?: boolean) => viewReader<bigint>('getBigInt64', I64_S, undefined, le)
export const i64ww = (le?: boolean) => viewWriter<bigint>('setBigInt64', I64_S, le)

export const i64jwr = (le?: boolean) => jitViewReader('getBigInt64', I64_S, undefined, le)
export const i64jww = (le?: boolean) => jitViewWriter('setBigInt64', I64_S, le)

export const i64nr = (le?: boolean) => bufferReader<bigint>(le ? 'readBigInt64LE' : 'readBigInt64BE', I64_S)
export const i64nw = (le?: boolean) => bufferWriter<bigint>(le ? 'writeBigInt64LE' : 'writeBigInt64BE', I64_S)

export const i64jnr = (le?: boolean) => jitBufferReader(le ? 'readBigInt64LE' : 'readBigInt64BE', I64_S)
export const i64jnw = (le?: boolean) => jitBufferWriter(le ? 'writeBigInt64LE' : 'writeBigInt64BE', I64_S)
