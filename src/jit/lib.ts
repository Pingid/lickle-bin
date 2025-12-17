const typeId = Symbol('Ref')

export type Ref<T> = { readonly [typeId]: T; toString: () => string }
export type Value<T> = Ref<T> | T

type Locals = Record<string, any>

/**
 * A generic, typesafe builder for generating JavaScript code.
 */
export type JitBuilder<L extends Locals = Locals> = {
  locals: L
  // --- Values ---
  /** Create a reference from a literal JS value (number, string, boolean). */
  literal: <T extends string | number | boolean | bigint | null | undefined>(val: T) => Ref<T>
  /** Create a reference from a raw piece of code. USE WITH CAUTION. */
  raw: <T>(code: string) => Ref<T>
  /** Reference to global objects (e.g., Math, Buffer). */
  global: <K extends keyof typeof globalThis>(name: K) => Ref<(typeof globalThis)[K]>

  // --- Variables ---
  /** Declare a `const` variable with an initial value. */
  const: <T>(name: string, value: Value<T>) => Ref<T>
  /** Declare a `let` variable with an initial value. */
  let: <T>(name: string, value: Value<T>) => Ref<T>
  /** Assign a new value to an existing variable or property. */
  assign: <T>(target: Ref<T>, value: Value<T>) => void

  // --- Access ---
  /** Access a property of an object: `obj.key` or `obj['key']`. */
  prop: <T, K extends keyof T>(obj: Ref<T>, key: Value<K>) => Ref<T[K]>
  /** Access an array element: `arr[index]`. */
  at: <T>(arr: Ref<ArrayLike<T> | Uint8Array>, index: Ref<number> | number) => Ref<T>

  /** Perform an operation on two values. */
  op: Op

  /** Perform a unary operation on a value. */
  unary: Unary

  // --- Control Flow ---
  /** Ternary expression: `cond ? then : otherwise` */
  ternary: <T>(condition: Ref<any>, thenVal: Value<T>, elseVal: Value<T>) => Ref<T>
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
  call: <T extends (...args: any) => R, R>(fn: Ref<T>, ...args: TParams<Params<T>>) => Ref<R>
  /** Call a method on an object. */
  callMethod: <T, K extends keyof T>(obj: Ref<T>, method: K, ...args: TParams<Params<T[K]>>) => Ref<Returns<T[K]>>
  /** Execute an expression as a statement. */
  exec: (val: Ref<any>) => void
}

type Op = {
  <T extends number | bigint, K extends MathOp | BitwiseOp>(a: Value<T>, op: K, b: Value<T>): Ref<T>
  <T, K extends ComparisonOp>(a: Value<T>, op: K, b: Value<T>): Ref<boolean>
  <A, B>(a: Value<A | undefined | null>, op: '||' | '??', b: Value<B>): Ref<A | B>
  <A, B>(a: Value<A>, op: '&&', b: Value<B>): Ref<boolean>
}

type ComparisonOp = '===' | '!==' | '>' | '<' | '>=' | '<='
type MathOp = '+' | '-' | '*' | '/' | '%'
type BitwiseOp = '<<' | '>>' | '>>>' | '&' | '|' | '^' | '~'

type Unary = {
  (op: '-', val: Value<number>): Ref<number>
  <T>(op: '!', val: Value<T>): Ref<boolean>
  <T>(
    op: 'typeof',
    val: Value<T>,
  ): Ref<'string' | 'number' | 'bigint' | 'boolean' | 'symbol' | 'undefined' | 'object' | 'function'>
}

// callMethod
type TParams<T> = { [K in keyof T]: T[K] | Ref<T[K]> }
type Returns<T> = T extends (...args: any[]) => infer R ? R : never
type Params<T> = T extends (...args: infer U) => any ? U : never

export interface CodeGenerator<L extends Locals = Locals> {
  locals: L
  /** Generate a unique variable name (e.g. "v_1") */
  var(prefix?: string): string
  /** Push a statement line (handles indentation) */
  stmt(code: string): void
  /** Open a block (e.g. "if (...) {") and indent */
  block(header: string, body: () => void): void
}

const createBuilder = <L extends Locals>(gen: CodeGenerator<L>): JitBuilder<L> => {
  // Helper: Cast any value to a string representation for code generation
  const v = (val: any): string => {
    if (val === null) return 'null'
    if (val === undefined) return 'undefined'
    // If it's a Reference object
    if (typeof val === 'object' && typeId in val) return val.toString()
    // If it's a string, wrap in quotes
    if (typeof val === 'string') return JSON.stringify(val)
    // Numbers, booleans, bigints
    if (typeof val === 'bigint') return `${val}n`
    return String(val)
  }

  // Helper: Create a phantom Ref object
  const ref = <T>(str: string): Ref<T> => ({ toString: () => str, [typeId]: null as any }) as Ref<T>

  return {
    locals: gen.locals,
    literal: (val) => ref(v(val)),
    raw: (code) => ref(code),
    global: (name) => ref(name),

    const: (name, val) => {
      const id = gen.var(name)
      gen.stmt(`const ${id} = ${v(val)}`)
      return ref(id)
    },
    let: (name, val) => {
      const id = gen.var(name)
      gen.stmt(`let ${id} = ${v(val)}`)
      return ref(id)
    },
    assign: (target, val) => gen.stmt(`${target} = ${v(val)}`),

    prop: (obj, key) => {
      // safe property access check
      if (typeof key === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)) {
        return ref(`${obj}.${key}`)
      }
      return ref(`${obj}[${v(key)}]`)
    },
    at: (arr, index) => ref(`${arr}[${v(index)}]`),

    unary: (op: string, val: Value<any>) => ref(`(${op} ${v(val)})`) as any,
    op: (a: Value<any>, op: string, b: Value<any>) => ref(`(${v(a)} ${op} ${v(b)})`) as any,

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

export const build = <L extends Locals>(locals: L, fn: (gen: JitBuilder<L>) => void) => {
  const lines: string[] = []
  let varCount = 0
  let indentLevel = 0

  const push = (str: string) => lines.push(`${'  '.repeat(indentLevel)}${str}`)

  const gen = createBuilder({
    locals,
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
