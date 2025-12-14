import { Kernel } from '../backend.js'

export interface JitKernel extends Kernel {
  Num: string
  BigNum: string
  Str: string
  Bytes: string
  Bool: string
  Buffer: string
}

// Extend the interface to include new methods
export type JitContext = {
  var: (prefix?: string) => string
  write: (code: string) => void
  import: (name: string, value: any) => string
  access: (value: any, key: string | number) => string
  view: string
  pos: string
  buf: string

  /** Defines a 'const' and returns the variable name */
  def: (strings: TemplateStringsArray | string, ...values: any[]) => string
  /** Defines a 'let' and returns the variable name */
  let: (strings: TemplateStringsArray | string, ...values: any[]) => string
  /** Writes a statement, handling semicolons and indentation */
  stmt: (strings: TemplateStringsArray | string, ...values: any[]) => void
  /** Creates a scoped block { ... } with auto-indentation */
  block: (header: string, body: () => void) => void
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

  return {
    var: (p = 'v') => `${p}_${vCount++}`,
    import: (name, val) => {
      if (valueToName.has(val)) return valueToName.get(val)!
      const id = `__${name}_${imports.size}`
      imports.set(id, val)
      valueToName.set(val, id)
      return id
    },
    access: (v, k) => {
      if (typeof k === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)) return `${v}.${k}`
      return `${v}[${typeof k === 'string' ? `'${k}'` : k}]`
    },
    // Modified 'write' to respect indentation for legacy calls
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

    imports,
    body: () => lines.join('\n'),
  }
}
