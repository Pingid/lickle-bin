import { Kernel } from '../backend.js'

// 1. Detect Environment Once
// @ts-ignore
const IS_BUN = typeof Bun !== 'undefined'
const IS_NODE = !IS_BUN && typeof Buffer !== 'undefined'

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
  // ... [Standard methods] ...
  var: (prefix?: string) => string
  write: (code: string) => void
  import: (name: string, value: any) => string
  use: (key: keyof Dependencies) => void
  access: (value: any, key: string | number) => string
  view: string
  pos: string
  buf: string
  assign: (target: string, value: string | TemplateStringsArray, ...args: any[]) => void
  def: (strings: TemplateStringsArray | string, ...values: any[]) => string
  let: (strings: TemplateStringsArray | string, ...values: any[]) => string
  stmt: (strings: TemplateStringsArray | string, ...values: any[]) => void
  block: (header: string, body: () => void) => void
  check: (condition: string, message: string) => void
  loop: (count: string, body: (i: string) => void) => void
  skip: (n: number) => void

  // Helper abstractions (Public API)
  readString: (byteLength: string) => string
  writeString: (stringVar: string) => string
}

export const createCtx = (
  bufVarName: string,
): JitContext & {
  imports: Map<string, any>
  body: () => string
  isViewUsed: () => boolean
  init: () => string // New: Code to run at start of function
} => {
  let viewUsed = false
  let vCount = 0
  let indentLevel = 2
  const lines: string[] = []

  const valueToName = new Map<any, string>()
  const imports = new Map<string, any>()

  const push = (str: string) => lines.push('  '.repeat(indentLevel) + str)
  const raw = (s: TemplateStringsArray | string, v: any[]) => (typeof s === 'string' ? s : String.raw({ raw: s }, ...v))

  const importFn = (name: string, val: any) => {
    if (valueToName.has(val)) return valueToName.get(val)!
    const id = `__${name}_${imports.size}`
    imports.set(id, val)
    valueToName.set(val, id)
    return id
  }

  // Define const helper
  const def = (s: TemplateStringsArray | string, ...v: any[]) => {
    const name = `v_${vCount++}`
    push(`const ${name} = ${raw(s, v)};`)
    return name
  }

  // Dependencies
  const scratchBuf = new Uint8Array(8)
  const scratchView = new DataView(scratchBuf.buffer)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  return {
    // ... [Standard methods implementation] ...
    var: (p = 'v') => `${p}_${vCount++}`,
    import: importFn,
    use: (key) => {
      if (key === 'scratchBuf') return importFn('scratchBuf', scratchBuf)
      if (key === 'scratchView') return importFn('scratchView', scratchView)
      if (key === 'decoder') return importFn('decoder', decoder)
      if (key === 'encoder') return importFn('encoder', encoder)
      throw new Error(`Unknown dependency: ${key}`)
    },
    access: (v, k) =>
      typeof k === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)
        ? `${v}.${k}`
        : `${v}[${typeof k === 'string' ? `'${k}'` : k}]`,
    write: (l) => push(l),
    get view() {
      viewUsed = true
      return 'view'
    },
    isViewUsed: () => viewUsed,
    pos: 'pos',
    buf: bufVarName, // Use the actual argument name passed to createCtx

    stmt: (s, ...v) => {
      const c = raw(s, v)
      push(`${c}${c.endsWith(';') || c.endsWith('}') ? '' : ';'}`)
    },
    def,
    let: (s, ...v) => {
      const n = `i_${vCount++}`
      push(`let ${n} = ${raw(s, v)};`)
      return n
    },
    block: (h, b) => {
      push(`${h} {`)
      indentLevel++
      b()
      indentLevel--
      push(`}`)
    },
    check: (c, m) => push(`if (${c}) throw new Error(${JSON.stringify(m)});`),
    loop: (cnt, b) => {
      const i = `i_${vCount++}`
      push(`for (let ${i} = 0; ${i} < ${cnt}; ${i}++) {`)
      indentLevel++
      b(i)
      indentLevel--
      push(`}`)
    },
    skip: (n) => push(`${n === 1 ? 'pos++;' : `pos += ${n};`}`),
    assign: (t, s, ...v) => push(`${t} = ${raw(s, v)};`),

    // Environment-Specific String Helpers
    readString: (byteLength) => {
      if (IS_NODE || IS_BUN) return def`${bufVarName}.toString('utf8', pos, pos + ${byteLength})`
      const dec = importFn('decoder', decoder)
      return def`${dec}.decode(${bufVarName}.subarray(pos, pos + ${byteLength}))`
    },

    writeString: (stringVar) => {
      if (IS_BUN) {
        // @ts-ignore
        return def`${bufVarName}.utf8Write ? ${bufVarName}.utf8Write(${stringVar}, pos) : ${bufVarName}.write(${stringVar}, pos)`
      } else if (IS_NODE) {
        return def`${bufVarName}.write(${stringVar}, pos)`
      }
      const enc = importFn('encoder', encoder)
      const res = def`${enc}.encodeInto(${stringVar}, ${bufVarName}.subarray(pos))`
      return `${res}.written`
    },

    // INTERNAL: Generates the initialization code block
    init: () => {
      if (typeof Buffer !== 'undefined') {
        const BufClass = importFn('Buffer', Buffer)
        // Return code string, don't push() directly
        return `if (!${bufVarName}.write) { ${bufVarName} = ${BufClass}.from(${bufVarName}.buffer, ${bufVarName}.byteOffset, ${bufVarName}.byteLength); }`
      }
      return ''
    },

    imports,
    body: () => lines.join('\n'),
  }
}

export const compile = (name: string, bufArgName: string, args: string[], body: (c: JitContext) => void): Function => {
  const c = createCtx(bufArgName)
  body(c)

  let code = c.body()

  // 1. Inject Buffer Upgrade (Automatic)
  const initCode = c.init()
  if (initCode) {
    code = initCode + '\n' + code
  }

  // 2. Inject DataView (Only if used)
  if (c.isViewUsed()) {
    code = `const ${c.view} = new DataView(${c.buf}.buffer, ${c.buf}.byteOffset, ${c.buf}.byteLength);\n` + code
  }

  const importKeys = Array.from(c.imports.keys())
  const importValues = Array.from(c.imports.values())

  const def = `function ${name}(${args.join(', ')}) {
    ${code}
  }`
  const factory = new Function(...importKeys, `return ${def}`)
  return factory(...importValues)
}
