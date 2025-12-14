import { Kernel } from '../backend.js'

export interface JitKernel extends Kernel {
  Num: string
  BigNum: string
  Str: string
  Bytes: string
  Bool: string
  Buffer: string
}

export type JitContext = {
  // Generate a unique variable name
  var: (prefix?: string) => string
  // Add a line of code
  write: (code: string) => void
  // Register an external value (like TextDecoder) and get its var name
  import: (name: string, value: any) => string
  // Access a property of an object
  access: (value: any, key: string | number) => string
  // The variable name of the DataView
  view: string
  // The variable name of the position cursor
  pos: string
  // The variable name of the buffer (Uint8Array)
  buf: string
}

export const createCtx = (): JitContext & { imports: Map<string, any>; body: () => string } => {
  let vCount = 0
  const lines: string[] = []

  const valueToName = new Map<any, string>()
  const imports = new Map<string, any>()

  return {
    var: (p = 'v') => `${p}_${vCount++}`,
    write: (l) => lines.push(l),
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
    view: 'view',
    pos: 'pos',
    buf: 'buf',
    imports,
    body: () => lines.join('\n'),
  }
}
