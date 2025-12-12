import { Kernel, URItoKind } from './kernel.js'

/**
 * 1. REGISTER THE RUNTIME LOGIC
 * We tell TypeScript: "If the ID is 'RunHKT', the result is just A"
 */
declare module './kernel.js' {
  interface URItoKind<A> {
    RunHKT: A
  }
}

/**
 * 2. Define the Kernel
 */
export interface RuntimeKernel extends Kernel {
  readonly hkt: 'RunHKT'

  Num: number
  Str: string
  Buf: Uint8Array
}
// (array: ArrayLike<number>, offset?: number) => void
// k.set()
// const k = new Uint8Array(10)
