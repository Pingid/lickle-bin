import { Encoder, Decoder, Writer, Reader, Cursor } from '../core.js'
import { JitKernel, Ref, Var, isVar } from '../poly.js' // Assuming poly.ts from previous step

// Helper: "Unwrap" a value to its string representation code
// - Var("t0") -> "t0"
// - 5         -> "5"
// - "hello"   -> "'hello'"
const str = (v: any): string => {
  if (isVar(v)) return v.name
  if (typeof v === 'string') return JSON.stringify(v)
  return String(v)
}

export const compileEncoder = <E>(codec: Encoder<JitKernel, E>) => {
  const instructions: string[] = [] // Main logic body
  const setup: string[] = [] // Variable setup (const t1 = ...)
  const imports: Record<string, string> = {} // External tools (TextEncoder)
  const sizeExprs: string[] = [] // Expressions to calculate buffer size

  let varCount = 0
  const nextVar = () => `t${varCount++}`

  // The Tracing Writer
  const ctx: Writer<JitKernel> = {
    ops: {
      encodeUtf8: (v) => {
        if (!imports['ENC']) imports['ENC'] = 'new TextEncoder()'
        const name = nextVar()
        setup.push(`const ${name} = ENC.encode(${str(v)});`)
        return new Var<Uint8Array>(name)
      },
    },

    write: (size, fn) => {
      // 1. Track size for allocation
      sizeExprs.push(str(size))

      // 2. Proxy the View to capture "view.setX(pos, val)"
      const proxyView = new Proxy({} as any, {
        get:
          (_, method) =>
          (...args: any[]) => {
            instructions.push(`view.${String(method)}(${args.map(str).join(', ')});`)
          },
      })

      // 3. Proxy the Buffer to capture "buf.set(val, pos)"
      const proxyBuf = new Proxy({} as any, {
        get:
          (_, method) =>
          (...args: any[]) => {
            instructions.push(`buf.${String(method)}(${args.map(str).join(', ')});`)
          },
      })

      // 4. Run the callback
      fn({
        view: proxyView,
        buf: proxyBuf,
        pos: new Var('pos'), // The 'pos' variable in the generated code
        add: (a: any, b: any) => new Var(`${str(a)} + ${str(b)}`),
      })

      // 5. Advance position
      instructions.push(`pos += ${str(size)};`)
    },
  }

  // Start Tracing
  // We pass a Variable named 'val' as the input
  codec.e(ctx, new Var<E>('val'))

  // Calculate Total Size Expression
  const totalSize = sizeExprs.length > 0 ? sizeExprs.join(' + ') : '0'

  // Assemble Function Body
  const body = [
    // 1. Imports
    ...Object.entries(imports).map(([k, v]) => `const ${k} = ${v};`),
    // 2. Setup (Pre-calculation)
    ...setup,
    // 3. Allocation
    `const buf = new Uint8Array(${totalSize});`,
    `const view = new DataView(buf.buffer);`,
    `let pos = 0;`,
    // 4. Execution
    ...instructions,
    `return buf;`,
  ].join('\n')

  return new Function('val', body) as (val: E) => Uint8Array
}

// ==========================================
// 2. Compile Decoder
// ==========================================

export const compileDecoder = <D>(codec: Decoder<JitKernel, D>) => {
  const instructions: string[] = []
  const imports: Record<string, string> = {}

  let varCount = 0
  const nextVar = () => `t${varCount++}`

  // The Tracing Reader
  const ctx: Reader<JitKernel> = {
    ops: {
      decodeUtf8: (v) => {
        if (!imports['DEC']) imports['DEC'] = 'new TextDecoder()'
        // v is already a variable (e.g. "t1")
        return new Var<string>(`DEC.decode(${str(v)})`)
      },
    },

    read: (size, fn) => {
      // 1. Proxy View (e.g. view.getUint32)
      const proxyView = new Proxy({} as any, {
        get:
          (_, method) =>
          (...args: any[]) => {
            // Returns a NEW variable representing the result expression
            // e.g. Var("view.getUint32(pos, true)")
            return new Var(`view.${String(method)}(${args.map(str).join(', ')})`)
          },
      })

      // 2. Proxy Buffer (e.g. buf.subarray)
      const proxyBuf = new Proxy({} as any, {
        get:
          (_, method) =>
          (...args: any[]) => {
            return new Var(`buf.${String(method)}(${args.map(str).join(', ')})`)
          },
      })

      // 3. Run callback to get the Expression Variable
      const resultExpr = fn({
        view: proxyView,
        buf: proxyBuf,
        pos: new Var('pos'),
        add: (a: any, b: any) => new Var(`${str(a)} + ${str(b)}`),
      })

      // 4. Assign the expression to a concrete variable line
      // const t0 = view.getUint32(pos);
      const varName = nextVar()
      instructions.push(`const ${varName} = ${str(resultExpr)};`)

      // 5. Advance position
      instructions.push(`pos += ${str(size)};`)

      // 6. Return the variable handle
      return new Var(varName) as any
    },
  }

  // Start Tracing
  const resultVar = codec.d(ctx)

  // Assemble Body
  const body = [
    ...Object.entries(imports).map(([k, v]) => `const ${k} = ${v};`),
    `const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);`,
    `let pos = 0;`,
    ...instructions,
    `return ${str(resultVar)};`,
  ].join('\n')

  return new Function('buf', body) as (buf: Uint8Array) => D
}
