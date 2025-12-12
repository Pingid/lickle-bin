import { Kernel } from './kernel.js'

export class Var<T> {
  declare readonly _t: T
  constructor(public name: string) {}
  get length() {
    return new Var<number>(`${this.name}.length`)
  }
  toString() {
    return this.name
  }
}

export const isVar = (v: unknown): v is Var<any> => v instanceof Var
export type Ref<T> = T | Var<T>

/**
 * 1. REGISTER THE JIT LOGIC
 * We tell TypeScript: "If the ID is 'JitHKT', the result is Ref<A>"
 */
declare module './kernel.js' {
  interface URItoKind<A> {
    JitHKT: Ref<A>
  }
}

export type JitBuf = {
  readonly length: Ref<number>
  subarray: (start: Ref<number>, end?: Ref<number>) => JitBuf
  set: (array: JitBuf, offset?: Ref<number>) => void
}

/**
 * 2. Define the Kernel
 */
export interface JitKernel extends Kernel {
  // This string literal MUST match the property name above
  readonly hkt: 'JitHKT'

  // Specific types for JIT
  Num: Ref<number>
  Str: Var<string>
  Buf: JitBuf
}
