import { BackendFamily } from '../backend.js'

import { createReader } from './reader.js'
import { createWriter } from './writer.js'
import { createSizer } from './sizer.js'

export const jitt: BackendFamily = {
  name: 'runtime',
  sizer: createSizer,
  writer: createWriter,
  reader: createReader,
}
