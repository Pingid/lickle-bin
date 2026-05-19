// TypeScript compiler perf bench: measures type-check time for fixtures that
// stress the library's inference (lens, nested composites, unions).
//
// Fixtures live as real .ts files in ./fixtures/. They are valid TypeScript
// on their own (typechecked by `pnpm typecheck`) and use `_N_` as a literal
// identifier suffix. At bench time we read each fixture, split off the import
// header at the first blank line, then repeat the body N times with `_N_`
// substituted to amplify the per-fixture signal above the fixed cost of
// resolving lib.d.ts and src/** for every fresh Program.
import * as ts from 'typescript'
import * as path from 'node:path'
import * as fs from 'node:fs'

const fxDir = path.join(import.meta.dirname, 'fixtures')
// Virtual file path that fixture content is fed into. Lives at the same depth
// as real fixtures so their `'../../../src/index.js'` imports resolve here too.
const fxPath = path.join(fxDir, '__virtual__.ts')

const REPEAT = 4

// Map of display name → fixture file in ./fixtures/.
const fxs: [name: string, file: string][] = [
  ['baseline', 'baseline.ts'],
  ['lens / wide-40', 'lens-wide.ts'],
  ['lens / deep-8', 'lens-deep.ts'],
  ['lens / recursive', 'lens-recursive.ts'],
  ['lens / bound', 'lens-bound.ts'],
  ['composite / nested', 'composite-nested.ts'],
  ['composite / struct-of-structs', 'composite-struct-of-structs.ts'],
  ['union / keyed-16', 'union-keyed.ts'],
  ['union / tagged-10', 'union-tagged.ts'],
  ['union / lens-keyed', 'union-lens-keyed.ts'],
]

const loadFx = (file: string, repeat: number): string => {
  const raw = fs.readFileSync(path.join(fxDir, file), 'utf8').trim()
  if (repeat <= 1) return raw
  const sep = raw.indexOf('\n\n')
  const head = sep < 0 ? '' : raw.slice(0, sep)
  const body = sep < 0 ? raw : raw.slice(sep + 2)
  return head + '\n' + Array.from({ length: repeat }, (_, i) => body.replaceAll('_N_', String(i))).join('\n\n')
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

// Resolve all fixture sources up-front (baseline runs once, others REPEAT times).
const fxSrcs = fxs.map(([name, file]) => [name, loadFx(file, name === 'baseline' ? 1 : REPEAT)] as const)

// Pre-warm caches (lib.d.ts, src/**) using the baseline fixture.
measure(fxSrcs[0]![1])

const rows: Record<string, R> = {}
const json = !!process.env['BENCH_JSON']
const w = Math.max(8, ...fxs.map(([n]) => n.length))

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
for (const [name, src] of fxSrcs) {
  const { r, diags } = measure(src)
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
  // ms → ns to match the units in bench/codec/snapshots/* (so cmp.ts's fmt works).
  const ns: Record<string, R> = {}
  for (const [k, v] of Object.entries(rows)) ns[k] = { avg: v.avg * 1e6, min: v.min * 1e6, p75: v.p75 * 1e6 }
  process.stdout.write(JSON.stringify({ rows: ns }))
}
