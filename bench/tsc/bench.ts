// TypeScript compiler perf bench: measures type-check time for fixtures that
// stress the library's inference (lens, nested composites, unions). Each fixture
// is virtualised through the compiler host; lib/source files are cached so we
// only pay for type checking per iteration.
import * as ts from 'typescript'
import * as path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const fxPath = path.join(root, 'bench/tsc/__tsc_fixture.ts')

// Each fixture imports the live source so inference reflects the working tree.
// Repeating type instantiations 4x amplifies the per-fixture signal above the
// fixed cost of resolving lib.d.ts and src/** for every fresh Program.
const REPEAT = 4
const rep = (body: (i: number) => string) =>
  Array.from({ length: REPEAT }, (_, i) => body(i)).join('\n')

const fxs: Record<string, string> = {
  baseline: `
import * as b from '../../src/index.js'
const c = b.u32(); const L = b.lens(c); void L
`,

  'lens / wide-40': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const c${i} = b.struct({
  a:b.u8(),b:b.u8(),c:b.u8(),d:b.u8(),e:b.u8(),f:b.u8(),g:b.u8(),h:b.u8(),
  i:b.u16(),j:b.u16(),k:b.u16(),l:b.u16(),m:b.u32(),n:b.u32(),o:b.u32(),p:b.u32(),
  q:b.u32(),r:b.u32(),s:b.u32(),t:b.u32(),u:b.f64(),v:b.f64(),w:b.bool(),x:b.bool(),
  y:b.utf8(),z:b.utf8(),A:b.u8(),B:b.u8(),C:b.u8(),D:b.u8(),E:b.u8(),F:b.u8(),
  G:b.u16(),H:b.u16(),I:b.u32(),J:b.u32(),K:b.u32(),L:b.u32(),M:b.utf8(),N:b.utf8(),
})
const L${i} = b.lens(c${i})
void L${i}.a; void L${i}.K; void L${i}.N
`,
)}
`,

  'lens / deep-8': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const c${i} = b.struct({ a: b.struct({ b: b.struct({ c: b.struct({ d: b.struct({ e: b.struct({ f: b.struct({ g: b.struct({ h: b.u32() }) }) }) }) }) }) }) })
const L${i} = b.lens(c${i})
void L${i}.a.b.c.d.e.f.g.h.$read
`,
)}
`,

  'lens / recursive': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
type T${i} = { v: number; ch: T${i}[] }
const t${i}: b.Lazy<T${i},T${i}> = b.lazy(() => b.struct({ v: b.u32(), ch: b.list(t${i}) }))
const L${i} = b.lens(t${i}); void L${i}
`,
)}
`,

  'lens / bound': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const c${i} = b.struct({
  a: b.tuple(b.u8(), b.u32(), b.utf8()),
  b: b.list(b.struct({ x: b.u8(), y: b.u16() })),
  c: b.array(b.u32(), 8),
  d: b.struct({ p: b.u8(), q: b.struct({ r: b.u32() }) }),
})
declare const buf${i}: Uint8Array
const B${i}: b.BoundLens<typeof c${i}> = b.lens(c${i}).bind(buf${i})
void B${i}.a; void B${i}.b; void B${i}.c; void B${i}.d
`,
)}
`,

  'composite / nested': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const c${i} = b.struct({
  a: b.tuple(b.u8(), b.list(b.struct({ x: b.utf8(), y: b.u32() }))),
  b: b.framed(b.map(b.utf8(), b.list(b.struct({ k: b.u8(), v: b.f64() })))),
  c: b.array(b.struct({ p: b.u8(), q: b.struct({ r: b.u16(), s: b.u32() }) }), 10),
  d: b.framed(b.set(b.struct({ k: b.utf8(), v: b.u32() }))),
  e: b.list(b.tuple(b.utf8(), b.list(b.u32()), b.struct({ z: b.u16() }))),
})
type D${i} = b.Decoded<typeof c${i}>
const _v${i}: D${i} = null as any; void _v${i}
`,
)}
`,

  'composite / struct-of-structs': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const inner${i} = b.struct({ a: b.u32(), b: b.u32(), c: b.utf8(), d: b.bool() })
const c${i} = b.struct({
  a: inner${i}, b: inner${i}, c: inner${i}, d: inner${i}, e: inner${i}, f: inner${i}, g: inner${i}, h: inner${i},
  i: inner${i}, j: inner${i}, k: inner${i}, l: inner${i}, m: inner${i}, n: inner${i}, o: inner${i}, p: inner${i},
})
type D${i} = b.Decoded<typeof c${i}>
const _v${i}: D${i} = null as any; void _v${i}
`,
)}
`,

  'union / keyed-16': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const u${i} = b.union({
  a: b.u8(), b: b.u16(), c: b.u32(), d: b.f64(),
  e: b.utf8(), f: b.bool(), g: b.list(b.u8()), h: b.list(b.utf8()),
  i: b.struct({ x: b.u8() }), j: b.struct({ y: b.u16(), z: b.u32() }),
  k: b.tuple(b.u8(), b.utf8()), l: b.map(b.u8(), b.utf8()),
  m: b.list(b.struct({ p: b.u8(), q: b.u32() })),
  n: b.array(b.u32(), 4), o: b.set(b.utf8()), p: b.framed(b.utf8()),
})
type D${i} = b.Decoded<typeof u${i}>; type E${i} = b.Encodable<typeof u${i}>
const _d${i}: D${i} = null as any; const _e${i}: E${i} = null as any
void _d${i}; void _e${i}
`,
)}
`,

  'union / tagged-10': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const u${i} = b.union('k', [
  b.struct({ k: b.literal('a' as const), v: b.u8() }),
  b.struct({ k: b.literal('b' as const), v: b.u16() }),
  b.struct({ k: b.literal('c' as const), v: b.u32() }),
  b.struct({ k: b.literal('d' as const), v: b.f64() }),
  b.struct({ k: b.literal('e' as const), v: b.utf8() }),
  b.struct({ k: b.literal('f' as const), v: b.bool() }),
  b.struct({ k: b.literal('g' as const), v: b.list(b.u8()) }),
  b.struct({ k: b.literal('h' as const), v: b.struct({ x: b.u32(), y: b.utf8() }) }),
  b.struct({ k: b.literal('i' as const), v: b.tuple(b.u8(), b.u16(), b.u32()) }),
  b.struct({ k: b.literal('j' as const), v: b.array(b.u32(), 4) }),
])
type D${i} = b.Decoded<typeof u${i}>
const _v${i}: D${i} = null as any; void _v${i}
`,
)}
`,

  'union / lens-keyed': `
import * as b from '../../src/index.js'
${rep(
  (i) => `
const u${i} = b.union.fixed({
  a: b.u8(), b: b.u16(), c: b.u32(), d: b.f64(),
  e: b.array(b.u32(), 4), f: b.struct({ x: b.u8(), y: b.u8() }),
  g: b.array(b.u8(), 8), h: b.struct({ p: b.u32(), q: b.u16() }),
})
const L${i} = b.lens(u${i}); void L${i}
`,
)}
`,
}

const opts: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  types: [],
}

// Cache parsed SourceFiles across iterations (lib + src/) so we only pay for
// type checking. The fixture file is re-parsed each iteration.
const sfCache = new Map<string, ts.SourceFile | undefined>()
let fxSrc = ''
const host = ts.createCompilerHost(opts, true)
const origGetSF = host.getSourceFile.bind(host)
host.getSourceFile = (fn, lang, onErr, shouldCreate) => {
  if (fn === fxPath) return ts.createSourceFile(fn, fxSrc, lang, true)
  if (sfCache.has(fn)) return sfCache.get(fn)
  const sf = origGetSF(fn, lang, onErr, shouldCreate)
  sfCache.set(fn, sf)
  return sf
}
const origFE = host.fileExists.bind(host)
host.fileExists = (f) => f === fxPath || origFE(f)
const origRF = host.readFile.bind(host)
host.readFile = (f) => (f === fxPath ? fxSrc : origRF(f))

type R = { avg: number; min: number; p75: number }

const iters = Number(process.env['BENCH_TSC_ITERS'] ?? 7)
const perf = (ts as any).performance as {
  enable: () => void
  clearMeasures: (name?: string) => void
  getDuration: (name: string) => number
}
perf.enable()

const measure = (src: string): { r: R; diags: readonly ts.Diagnostic[] } => {
  fxSrc = src
  const checks: number[] = []
  let diags: readonly ts.Diagnostic[] = []
  // +1 iter: first iteration is discarded as per-fixture warmup
  for (let i = 0; i <= iters; i++) {
    perf.clearMeasures('Check')
    const prog = ts.createProgram([fxPath], opts, host)
    diags = ts.getPreEmitDiagnostics(prog)
    if (i > 0) checks.push(perf.getDuration('Check'))
  }
  const sorted = [...checks].sort((a, b) => a - b)
  return {
    r: {
      avg: checks.reduce((a, b) => a + b, 0) / checks.length,
      min: sorted[0]!,
      p75: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))]!,
    },
    diags,
  }
}

const fmt = (ms: number) => `${ms.toFixed(2)} ms`
const stripAnsi = (s: string) => s.replace(/\x1b\[\d+m/g, '')
const pad = (s: string, n: number, right = false) => {
  const sp = ' '.repeat(Math.max(0, n - stripAnsi(s).length))
  return right ? sp + s : s + sp
}
const dim = (s: string) => `\x1b[90m${s}\x1b[0m`

// Pre-warm caches (lib.d.ts, src/**) so first measured fixture isn't penalised.
// Use a non-trivial fixture so the checker has done real work before measurement.
measure(fxs['baseline']!)

const names = Object.keys(fxs)
const rows: Record<string, R> = {}
const json = !!process.env['BENCH_JSON']
const w = Math.max(8, ...names.map((n) => n.length))

if (!json) {
  console.log(
    '\x1b[1m' +
      pad('tsc bench (check time)', w) +
      '  ' +
      pad('min', 10, true) +
      '  ' +
      pad('avg', 10, true) +
      '  ' +
      pad('Δ base', 10, true) +
      '\x1b[0m',
  )
}
let baseMin = 0
for (const name of names) {
  const { r, diags } = measure(fxs[name]!)
  if (diags.length) {
    console.error(`\nfixture '${name}' has type errors:`)
    for (const d of diags) console.error('  ' + ts.flattenDiagnosticMessageText(d.messageText, '\n'))
    process.exit(1)
  }
  rows[`tsc / ${name}`] = r
  if (name === 'baseline') baseMin = r.min
  if (!json) {
    const delta = name === 'baseline' ? dim('-') : fmt(r.min - baseMin)
    console.log(pad(name, w) + '  ' + pad(fmt(r.min), 10, true) + '  ' + pad(fmt(r.avg), 10, true) + '  ' + pad(delta, 10, true))
  }
}

if (json) {
  // ms → ns to match the units in bench/snapshots/* produced by bench.ts
  const ns: Record<string, R> = {}
  for (const [k, v] of Object.entries(rows)) ns[k] = { avg: v.avg * 1e6, min: v.min * 1e6, p75: v.p75 * 1e6 }
  process.stdout.write(JSON.stringify({ benchmarks: [], layout: {}, rows: ns }))
}
