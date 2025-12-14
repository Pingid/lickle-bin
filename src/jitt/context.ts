import { Kernel } from '../backend.js'

export interface JitKernel extends Kernel {
  Num: string
  BigNum: string
  Str: string
  Bytes: string
  Bool: string
  Buffer: string
}

type Dependencies = {
  scratchBuf: Uint8Array
  scratchView: DataView
  decoder: TextDecoder
  encoder: TextEncoder
}

export type JitContext = {
  var: (prefix?: string) => string
  write: (code: string) => void
  import: (name: string, value: any) => string
  use: (key: keyof Dependencies) => void
  access: (value: any, key: string | number) => string
  view: string
  pos: string
  buf: string

  assign: (target: string, value: string | TemplateStringsArray, ...args: any[]) => void
  /** Defines a 'const' and returns the variable name */
  def: (strings: TemplateStringsArray | string, ...values: any[]) => string
  /** Defines a 'let' and returns the variable name */
  let: (strings: TemplateStringsArray | string, ...values: any[]) => string
  /** Writes a statement, handling semicolons and indentation */
  stmt: (strings: TemplateStringsArray | string, ...values: any[]) => void
  /** Creates a scoped block { ... } with auto-indentation */
  block: (header: string, body: () => void) => void
  /** Throws an error if condition is true */
  check: (condition: string, message: string) => void
  /** Creates a for loop abstraction */
  loop: (count: string, body: (i: string) => void) => void
  /** Skips n bytes by incrementing pos */
  skip: (n: number) => void
}

export const createCtx = (): JitContext & {
  imports: Map<string, any>
  body: () => string
  isViewUsed: () => boolean
} => {
  let viewUsed = false
  let vCount = 0
  let indentLevel = 0
  const lines: string[] = []

  const valueToName = new Map<any, string>()
  const imports = new Map<string, any>()

  const push = (str: string) => lines.push('  '.repeat(indentLevel) + str)

  const raw = (s: TemplateStringsArray | string, v: any[]) => {
    if (typeof s === 'string') return s
    return String.raw({ raw: s }, ...v)
  }

  const importFn = (name: string, val: any) => {
    if (valueToName.has(val)) return valueToName.get(val)!
    const id = `__${name}_${imports.size}`
    imports.set(id, val)
    valueToName.set(val, id)
    return id
  }

  const scratchBuf = new Uint8Array(8)
  const scratchView = new DataView(scratchBuf.buffer)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  return {
    var: (p = 'v') => `${p}_${vCount++}`,
    import: importFn,
    use: (key) => {
      if (key === 'scratchBuf') return importFn('scratchBuf', scratchBuf)
      if (key === 'scratchView') return importFn('scratchView', scratchView)
      if (key === 'decoder') return importFn('decoder', decoder)
      if (key === 'encoder') return importFn('encoder', encoder)
      throw new Error(`Unknown dependency: ${key}`)
    },
    access: (v, k) => {
      if (typeof k === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)) return `${v}.${k}`
      return `${v}[${typeof k === 'string' ? `'${k}'` : k}]`
    },
    write: (l) => push(l),
    get view() {
      viewUsed = true
      return 'view'
    },
    isViewUsed: () => viewUsed,
    pos: 'pos',
    buf: 'buf',

    stmt: (s, ...v) => {
      const code = raw(s, v)
      const suffix = code.endsWith(';') || code.endsWith('}') ? '' : ';'
      push(`${code}${suffix}`)
    },

    def: (s, ...v) => {
      const name = `v_${vCount++}`
      push(`const ${name} = ${raw(s, v)};`)
      return name
    },

    let: (s, ...v) => {
      const name = `i_${vCount++}`
      push(`let ${name} = ${raw(s, v)};`)
      return name
    },

    block: (header, body) => {
      push(`${header} {`)
      indentLevel++
      body()
      indentLevel--
      push(`}`)
    },

    check: (condition, message) => {
      push(`if (${condition}) throw new Error(${JSON.stringify(message)});`)
    },

    loop: (count, body) => {
      const i = `i_${vCount++}`
      push(`for (let ${i} = 0; ${i} < ${count}; ${i}++) {`)
      indentLevel++
      body(i)
      indentLevel--
      push(`}`)
    },

    skip: (n) => {
      push(`${n === 1 ? 'pos++;' : `pos += ${n};`}`)
    },

    assign: (target, s, ...v) => push(`${target} = ${raw(s, v)};`),
    imports,
    body: () => lines.join('\n'),
  }
}

export const compile = (name: string, args: string[], body: (c: JitContext) => void): Function => {
  const c = createCtx()
  body(c)

  let code = c.body()
  if (c.isViewUsed()) {
    code = `const ${c.view} = new DataView(${c.buf}.buffer, ${c.buf}.byteOffset, ${c.buf}.byteLength);\n` + code
  }

  const importKeys = Array.from(c.imports.keys())
  const importValues = Array.from(c.imports.values())

  const factory = new Function(
    ...importKeys,
    `return function ${name}(${args.join(', ')}) {
      ${code}
    }`,
  )
  return factory(...importValues)
}
