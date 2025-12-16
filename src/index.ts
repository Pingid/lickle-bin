import * as codecs from './codec/index.js'
import { compile } from './compile.js'

export * from './codec/index.js'
export * from './types.js'
export { compile }

export const t = { ...codecs, compile }
