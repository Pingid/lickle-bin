/**
 * A unique symbol used to simulate nominal typing for References.
 * This ensures Ref<string> cannot be passed to a function expecting Ref<number>.
 */
declare const typeId: unique symbol

/**
 * A Reference to a value in the generated code.
 * At runtime, this is just a wrapper around a string (the variable name).
 * At compile time, it carries the type information of the variable.
 */
export type Ref<T> = {
  readonly [typeId]: T
  /** Returns the variable name or expression string. */
  toString(): string
}

/**
 * The underlying text-generation backend.
 * This decouples the builder from your specific `src/jit.ts` implementation,
 * allowing you to swap out the string generator if needed.
 */
export interface CodeGenerator {
  /** Generate a unique variable name (e.g. "v_1") */
  var(prefix?: string): string
  /** Push a statement line (handles indentation) */
  stmt(code: string): void
  /** Open a block (e.g. "if (...) {") and indent */
  block(header: string, body: () => void): void
}

/**
 * A generic, typesafe builder for generating JavaScript code.
 */
export type JitBuilder = {
  // --- Values ---
  /** Create a reference from a literal JS value (number, string, boolean). */
  literal: <T extends string | number | boolean | bigint | null | undefined>(val: T) => Ref<T>
  /** Create a reference from a raw piece of code. USE WITH CAUTION. */
  raw: <T>(code: string) => Ref<T>
  /** Reference to global objects (e.g., Math, Buffer). */
  global: <T = any>(name: string) => Ref<T>

  // --- Variables ---
  /** Declare a `const` variable with an initial value. */
  def: <T>(name: string, value: Ref<T> | T) => Ref<T>
  /** Declare a `let` variable with an initial value. */
  let: <T>(name: string, value: Ref<T> | T) => Ref<T>
  /** Assign a new value to an existing variable or property. */
  assign: <T>(target: Ref<T>, value: Ref<T> | T) => void

  // --- Access ---
  /** Access a property of an object: `obj.key` or `obj['key']`. */
  prop: <T, K extends keyof T>(obj: Ref<T>, key: K | Ref<K>) => Ref<T[K]>
  /** Access an array element: `arr[index]`. */
  at: <T>(arr: Ref<ArrayLike<T> | Uint8Array>, index: Ref<number> | number) => Ref<T>

  // --- Math ---
  add: (a: Ref<number> | number, b: Ref<number> | number) => Ref<number>
  sub: (a: Ref<number> | number, b: Ref<number> | number) => Ref<number>
  mul: (a: Ref<number> | number, b: Ref<number> | number) => Ref<number>
  div: (a: Ref<number> | number, b: Ref<number> | number) => Ref<number>
  mod: (a: Ref<number> | number, b: Ref<number> | number) => Ref<number>

  // --- Bitwise ---
  shl: (a: Ref<number>, b: Ref<number> | number) => Ref<number>
  shr: (a: Ref<number>, b: Ref<number> | number) => Ref<number>
  ushr: (a: Ref<number>, b: Ref<number> | number) => Ref<number>
  and: (a: Ref<number>, b: Ref<number> | number) => Ref<number>
  or: (a: Ref<number>, b: Ref<number> | number) => Ref<number>
  xor: (a: Ref<number>, b: Ref<number> | number) => Ref<number>
  not: (a: Ref<number>) => Ref<number>

  // --- Comparison ---
  eq: <T>(a: Ref<T>, b: Ref<T> | T) => Ref<boolean>
  neq: <T>(a: Ref<T>, b: Ref<T> | T) => Ref<boolean>
  gt: <T>(a: Ref<T>, b: Ref<T> | T) => Ref<boolean>
  lt: <T>(a: Ref<T>, b: Ref<T> | T) => Ref<boolean>
  gte: <T>(a: Ref<T>, b: Ref<T> | T) => Ref<boolean>
  lte: <T>(a: Ref<T>, b: Ref<T> | T) => Ref<boolean>

  // --- Control Flow ---
  /** Ternary expression: `cond ? then : otherwise` */
  ternary: <T>(condition: Ref<boolean>, thenVal: Ref<T> | T, elseVal: Ref<T> | T) => Ref<T>
  /** If statement. */
  if: (condition: Ref<boolean>, thenBody: () => void, elseBody?: () => void) => void
  /** While loop. */
  while: (condition: () => Ref<boolean> | boolean, body: () => void) => void
  /** For loop (standard C-style): `for (let i = 0; i < limit; i++)` */
  for: (limit: Ref<number> | number, body: (i: Ref<number>) => void) => void
  /** Throw an error. */
  throw: (message: string) => void
  /** Return a value. */
  return: (value: Ref<any> | any) => void
  /** Break loop */
  break: () => void
  /** Continue loop */
  continue: () => void

  // --- Functions ---
  /** Call a function reference. */
  call: <T>(fn: Ref<(...args: any[]) => T>, ...args: (Ref<any> | any)[]) => Ref<T>
  /** Call a method on an object. */
  callMethod: <T, K extends keyof T>(obj: Ref<T>, method: K, ...args: TParams<Params<T[K]>>) => Ref<Returns<T[K]>>
  /** Execute an expression as a statement. */
  exec: (val: Ref<any>) => void
}

type TParams<T> = { [K in keyof T]: T[K] | Ref<T[K]> }
type Returns<T> = T extends (...args: any[]) => infer R ? R : never
type Params<T> = T extends (...args: infer U) => any ? U : never

// ============================================================================
// Implementation
// ============================================================================

/**
 * Creates a JitBuilder bound to a specific code generator backend.
 */
export const createJitBuilder = (gen: CodeGenerator): JitBuilder => {
  // Helper: Cast any value to a string representation for code generation
  const v = (val: any): string => {
    if (val === null) return 'null'
    if (val === undefined) return 'undefined'
    // If it's a Reference object
    if (typeof val === 'object' && 'toString' in val) return val.toString()
    // If it's a string, wrap in quotes
    if (typeof val === 'string') return JSON.stringify(val)
    // Numbers, booleans, bigints
    if (typeof val === 'bigint') return `${val}n`
    return String(val)
  }

  // Helper: Create a phantom Ref object
  const ref = <T>(str: string): Ref<T> =>
    ({
      toString: () => str,
    }) as Ref<T>

  return {
    literal: (val) => ref(v(val)),
    raw: (code) => ref(code),
    global: (name) => ref(name),

    def: (name, val) => {
      const id = gen.var(name)
      gen.stmt(`const ${id} = ${v(val)}`)
      return ref(id)
    },
    let: (name, val) => {
      const id = gen.var(name)
      gen.stmt(`let ${id} = ${v(val)}`)
      return ref(id)
    },
    assign: (target, val) => {
      gen.stmt(`${target} = ${v(val)}`)
    },

    prop: (obj, key) => {
      // safe property access check
      if (typeof key === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)) {
        return ref(`${obj}.${key}`)
      }
      return ref(`${obj}[${v(key)}]`)
    },
    at: (arr, index) => ref(`${arr}[${v(index)}]`),

    add: (a, b) => ref(`(${v(a)} + ${v(b)})`),
    sub: (a, b) => ref(`(${v(a)} - ${v(b)})`),
    mul: (a, b) => ref(`(${v(a)} * ${v(b)})`),
    div: (a, b) => ref(`(${v(a)} / ${v(b)})`),
    mod: (a, b) => ref(`(${v(a)} % ${v(b)})`),

    shl: (a, b) => ref(`(${v(a)} << ${v(b)})`),
    shr: (a, b) => ref(`(${v(a)} >>> ${v(b)})`), // Always use unsigned right shift for binary safety
    ushr: (a, b) => ref(`(${v(a)} >> ${v(b)})`),
    and: (a, b) => ref(`(${v(a)} & ${v(b)})`),
    or: (a, b) => ref(`(${v(a)} | ${v(b)})`),
    xor: (a, b) => ref(`(${v(a)} ^ ${v(b)})`),
    not: (a) => ref(`(~${v(a)})`),

    eq: (a, b) => ref(`(${v(a)} === ${v(b)})`),
    neq: (a, b) => ref(`(${v(a)} !== ${v(b)})`),
    gt: (a, b) => ref(`(${v(a)} > ${v(b)})`),
    lt: (a, b) => ref(`(${v(a)} < ${v(b)})`),
    gte: (a, b) => ref(`(${v(a)} >= ${v(b)})`),
    lte: (a, b) => ref(`(${v(a)} <= ${v(b)})`),

    ternary: (cond, t, e) => ref(`(${v(cond)} ? ${v(t)} : ${v(e)})`),

    if: (cond, thenBody, elseBody) => {
      gen.block(`if (${v(cond)})`, thenBody)
      if (elseBody) {
        gen.block('else', elseBody)
      }
    },

    while: (condFn, body) => {
      gen.block('while (true)', () => {
        const cond = condFn()
        if (cond !== true) {
          gen.stmt(`if (!(${v(cond)})) break`)
        }
        body()
      })
    },

    for: (limit, body) => {
      const i = gen.var('i')
      gen.block(`for (let ${i} = 0; ${i} < ${v(limit)}; ${i}++)`, () => body(ref(i)))
    },

    throw: (msg) => gen.stmt(`throw new Error(${JSON.stringify(msg)})`),
    return: (val) => gen.stmt(`return ${v(val)}`),
    break: () => gen.stmt('break'),
    continue: () => gen.stmt('continue'),

    call: (fn, ...args) => ref(`${fn}(${args.map(v).join(', ')})`),
    callMethod: (obj, method, ...args) => ref(`${obj}.${String(method)}(${args.map(v).join(', ')})`),
    exec: (val) => gen.stmt(v(val)),
  }
}

export const build = (fn: (gen: JitBuilder) => void) => {
  const lines: string[] = []
  let varCount = 0
  let indentLevel = 0

  const push = (str: string) => lines.push(`${'  '.repeat(indentLevel)}${str}`)

  const gen = createJitBuilder({
    var: (prefix = 'v') => `${prefix}_${varCount++}`,
    stmt: (code: string) => push(`${code};`),

    block: (header: string, body: () => void) => {
      push(`${header} {`)
      indentLevel++
      body()
      indentLevel--
      push(`}`)
    },
  })

  fn(gen)
  return lines.join('\n')
}
