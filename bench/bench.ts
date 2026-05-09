import { run, bench, group, summary } from 'mitata'

import * as b from '../src/index.js'

// ---------------- fixtures ----------------

const u32 = b.uint32()
const f64 = b.float64()
const bl = b.bool()

const fxd = b.struct({ a: b.uint32(), b: b.uint32(), c: b.float64(), d: b.bool() })
const dyn = b.struct({ id: b.uint32(), name: b.utf8(), tags: b.list(b.utf8()) })

const fxV = { a: 1, b: 2, c: 3.14159, d: true }
const dyV = { id: 42, name: 'alice', tags: ['admin', 'user', 'dev'] }

const ascii = 'hello world!'
const uni = '🦄 héllo 世界 שלום'
const big = 'x'.repeat(10_000)

const ints = Array.from({ length: 1000 }, (_, i) => i) as number[] & { length: 1000 }
const intsList = b.list(b.uint32())
const intsArr = b.array(1000, b.uint32())

const records = Array.from({ length: 100 }, (_, i) => ({ id: i, name: `n${i}`, tags: ['a', 'b'] }))
const recList = b.list(dyn)

const tagged = b.tagged({ n: b.uint32(), s: b.utf8(), st: dyn })
const tagV: b.Infer<typeof tagged>['encode'] = ['st', dyV]

const disc = b.discriminated('t', [
  b.struct({ t: b.literal('a'), v: b.uint32() }),
  b.struct({ t: b.literal('b'), v: b.utf8() }),
  b.struct({ t: b.literal('c'), v: b.list(b.uint32()) }),
])
const discV: b.Infer<typeof disc>['encode'] = { t: 'c', v: ints.slice(0, 10) }

type Tree = { v: number; ch: Tree[] }
const tree: b.BinCode<Tree> = b.lazy(() => b.struct({ v: b.uint32(), ch: b.list(tree) }))
const mkTree = (d: number, w: number): Tree =>
  d === 0 ? { v: d, ch: [] } : { v: d, ch: Array.from({ length: w }, () => mkTree(d - 1, w)) }
const treeV = mkTree(5, 4)

const jsonC = b.json<typeof dyV>()

// pre-encoded buffers for decode benches
const u32B = b.encode(u32, 0xdeadbeef)
const f64B = b.encode(f64, Math.PI)
const blB = b.encode(bl, true)
const fxdB = b.encode(fxd, fxV)
const dynB = b.encode(dyn, dyV)
const intsListB = b.encode(intsList, ints)
const intsArrB = b.encode(intsArr, ints)
const recListB = b.encode(recList, records)
const taggedB = b.encode(tagged, tagV)
const discB = b.encode(disc, discV)
const treeB = b.encode(tree, treeV)
const jsonB = b.encode(jsonC, dyV)

const dyJ = JSON.stringify(dyV)
const fxJ = JSON.stringify(fxV)
const recJ = JSON.stringify(records)
const treeJ = JSON.stringify(treeV)

// ---------------- benches ----------------

group('primitives', () => {
  bench('encode uint32', () => b.encode(u32, 0xdeadbeef))
  bench('decode uint32', () => b.decode(u32, u32B))
  bench('encode float64', () => b.encode(f64, Math.PI))
  bench('decode float64', () => b.decode(f64, f64B))
  bench('encode bool', () => b.encode(bl, true))
  bench('decode bool', () => b.decode(bl, blB))
})

group('utf8 encode', () => {
  bench('ascii (12B)', () => b.encode(b.Utf8, ascii))
  bench('unicode (mixed)', () => b.encode(b.Utf8, uni))
  bench('ascii (10kB)', () => b.encode(b.Utf8, big))
})

group('struct fixed', () => {
  summary(() => {
    bench('lickle encode', () => b.encode(fxd, fxV)).baseline(true)
    bench('JSON.stringify', () => JSON.stringify(fxV))
    bench('lickle decode', () => b.decode(fxd, fxdB))
    bench('JSON.parse', () => JSON.parse(fxJ))
  })
})

group('struct dynamic', () => {
  summary(() => {
    bench('lickle encode', () => b.encode(dyn, dyV)).baseline(true)
    bench('b.json encode', () => b.encode(jsonC, dyV))
    bench('JSON.stringify', () => JSON.stringify(dyV))
    bench('lickle decode', () => b.decode(dyn, dynB))
    bench('b.json decode', () => b.decode(jsonC, jsonB))
    bench('JSON.parse', () => JSON.parse(dyJ))
  })
})

group('list 1000 uint32', () => {
  summary(() => {
    bench('list encode', () => b.encode(intsList, ints)).baseline(true)
    bench('array encode', () => b.encode(intsArr, ints))
    bench('list decode', () => b.decode(intsList, intsListB))
    bench('array decode', () => b.decode(intsArr, intsArrB))
  })
})

group('list of 100 structs', () => {
  summary(() => {
    bench('lickle encode', () => b.encode(recList, records)).baseline(true)
    bench('JSON.stringify', () => JSON.stringify(records))
    bench('lickle decode', () => b.decode(recList, recListB))
    bench('JSON.parse', () => JSON.parse(recJ))
  })
})

group('unions', () => {
  bench('tagged encode', () => b.encode(tagged, tagV))
  bench('tagged decode', () => b.decode(tagged, taggedB))
  bench('discriminated encode', () => b.encode(disc, discV))
  bench('discriminated decode', () => b.decode(disc, discB))
})

group('recursive tree (d5/w4)', () => {
  summary(() => {
    bench('lickle encode', () => b.encode(tree, treeV)).baseline(true)
    bench('JSON.stringify', () => JSON.stringify(treeV))
    bench('lickle decode', () => b.decode(tree, treeB))
    bench('JSON.parse', () => JSON.parse(treeJ))
  })
})

group('writer paths', () => {
  summary(() => {
    bench('manual fixed (writer(s)+e+flush)', () => {
      const w = b.writer(fxd.s)
      fxd.e(w, fxV)
      w.flush()
    }).baseline(true)
    bench('encode fixed (auto)', () => b.encode(fxd, fxV))
    bench('encode dynamic (auto prepare)', () => b.encode(dyn, dyV))
    bench('manual prepare + writer(size)', () => {
      const p = b.prepare(dyn, dyV)
      const w = b.writer(p.size)
      p.write(w)
      w.flush()
    })
    bench('chunked writer (no size)', () => {
      const w = b.writer()
      dyn.e(w, dyV)
      w.flush()
    })
  })
})

await run()
