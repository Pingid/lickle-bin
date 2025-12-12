// ==========================================
// 1. The HKT Registry
// ==========================================

/**
 * The Global Registry.
 * Modules will add properties to this interface via "Declaration Merging".
 * * Key = The Kernel ID (e.g. "Jit", "Run")
 * Value = The generic type result
 */
export interface URItoKind<A> {
  // This is empty initially!
  // Implementations will add: "Jit": Ref<A>
  [key: string]: unknown
}

/** * A union of all registered Kernel IDs
 */
export type URIS = keyof URItoKind<any>

/**
 * The Apply Helper.
 * It looks up the logic in URItoKind and applies it to A.
 * * Example: Ret<'Jit', number> resolves to Ref<number>
 */
export type Ret<ID extends URIS, A> = URItoKind<A>[ID]

// 1. Define the Constraint for "Numbers"
// It must be either a real number OR a JIT Variable (which is an object)
// We exclude 'string' here, so passing '12' will fail!
export type SafeNum = number | { name: string }

export type SafeSrc<N extends SafeNum> = SafeBuf<N> | ArrayLike<number>

// 2. Define the Constraint for "Buffers"
// It must allow reading the length, which returns a SafeNum
export interface SafeBuf<N extends SafeNum> {
  readonly length: N
  // You can add other shared methods here if needed, like .subarray
  // subarray(start: N, end: N): SafeBuf<N>

  // set: (array: this, offset?: N) => void
  subarray: (start: N, end?: N) => this
  set(array: SafeSrc<N>, offset?: N): void
}

// ==========================================
// 2. The Kernel Definition
// ==========================================

export interface Kernel {
  // The unique ID pointing to the Registry Entry
  readonly hkt: URIS

  Num: SafeNum
  Str: any
  Buf: SafeBuf<this['Num']>
}

/**
 * The Smart Return Type.
 * 1. If T is the Kernel's Number type, return T.
 * 2. If T is the Kernel's Buffer type, return T.
 * 3. Otherwise, apply the HKT wrapper (Ret).
 */
export type ReadResult<K extends Kernel, T> = T extends K['Num'] ? T : T extends K['Buf'] ? T : URItoKind<T>[K['hkt']]

// export type PolymorphicBuf = {
//   readonly length: Ref<number>
//   subarray: (begin: Ref<number>, end?: Ref<number>) => PolymorphicBuf
//   set: (array: PolymorphicBuf | ArrayLike<number>, offset?: Ref<number>) => void
//   slice: (start?: Ref<number>, end?: Ref<number>) => PolymorphicBuf
// }
