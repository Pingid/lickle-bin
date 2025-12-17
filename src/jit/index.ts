import { Ref, JitBuilder, Value } from './lib.js'

export type { Ref }

type Dependencies = { scratchBuf: Uint8Array; scratchView: DataView; decoder: TextDecoder; encoder: TextEncoder }

type TargetBuffer = { js: Uint8Array; node: NodeBuffer; bun: BunBuffer }

type BunBuffer = {
  utf8Write: (str: string, start: number) => number
  write: (str: string, start: number) => number
}

type NodeBuffer = {
  set: (value: Uint8Array, start: number) => void
  writeUInt32BE: (value: number, start: number) => void
}

export type JitCursor = {
  pos: Ref<number>
  advance: (amount: Value<number>) => void

  dep: <K extends keyof Dependencies>(key: K) => Ref<Dependencies[K]>
  buffer: <T extends keyof TargetBuffer>(key: T) => Ref<TargetBuffer[T]>
}

export type JitContext = JitBuilder<JitCursor>
