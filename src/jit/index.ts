import { Ref, JitBuilder } from './lib.js'

export type { Ref }

type Dependencies = {
  scratchBuf: Uint8Array
  scratchView: DataView
  decoder: TextDecoder
  encoder: TextEncoder
}

export type JitCursor = {
  buf: Ref<Uint8Array>
  pos: Ref<number>
  increment: (amount: number | Ref<number>) => void
  use: <K extends keyof Dependencies>(key: K) => Ref<Dependencies[K]>
}

export type Jit2Context = { c: JitCursor; b: JitBuilder }
