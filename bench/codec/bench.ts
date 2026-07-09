import { run, bench, group } from 'mitata'

import * as b from '../../src/index.js'

// ---------------- fixtures ----------------

const fxd = b.struct({ a: b.u32(), b: b.u32(), c: b.f64(), d: b.bool() })
const dyn = b.struct({ id: b.u32(), name: b.utf8(), tags: b.list(b.utf8()) })
const dynPos = b.struct({ name: b.utf8(), age: b.u8(), score: b.u32() })

type Tree = { v: number; ch: Tree[] }
const tree: b.Codec.Type<Tree> = b.lazy(() => b.struct({ v: b.u32(), ch: b.list(tree) }))

const u8 = b.utf8()
const intList = b.list(b.u32())
const intArr = b.array(b.u32(), 1000)
const recList = b.list(dyn)
const strList = b.list(b.utf8())

const uK = b.keyed({ n: b.u32(), s: b.utf8(), o: b.struct({ id: b.u32(), name: b.utf8() }) })
const uT = b.tagged('kind', [
  b.struct({ kind: b.literal('n' as const), v: b.u32() }),
  b.struct({ kind: b.literal('s' as const), v: b.utf8() }),
  b.struct({ kind: b.literal('o' as const), v: b.struct({ id: b.u32(), name: b.utf8() }) }),
])
const uKF = b.keyed.fixed({ a: b.u8(), b: b.u32(), c: b.f64() })
const uTF = b.tagged.fixed('kind', [
  b.struct({ kind: b.literal('a' as const), v: b.u32() }),
  b.struct({ kind: b.literal('b' as const), v: b.f64() }),
])

const ints = Array.from({ length: 1000 }, (_, i) => i) as number[] & { length: 1000 }
const records = Array.from({ length: 100 }, (_, i) => ({ id: i, name: `n${i}`, tags: ['a', 'b'] }))
const txt = '🦄 héllo 世界 שלום'
const strs = ['hi', 'world', 'foo', 'bar', 'baz']
const mk = (d: number, w: number): Tree =>
  d === 0 ? { v: 0, ch: [] } : { v: d, ch: Array.from({ length: w }, () => mk(d - 1, w)) }

const fxdV = { a: 1, b: 2, c: 3.14, d: true }
const dynV = { id: 42, name: 'alice', tags: ['admin', 'user', 'dev'] }
const dynPosV = { name: 'alice', age: 30, score: 1000 }
const treeV = mk(5, 4)
const uKV = { o: { id: 42, name: 'alice' } }
const uTV = { kind: 'o' as const, v: { id: 42, name: 'alice' } }
const uKFV = { b: 1000 }
const uTFV = { kind: 'a' as const, v: 1000 }

const fxdB = b.encode(fxd, fxdV)
const dynB = b.encode(dyn, dynV)
const dynPosB = b.encode(dynPos, dynPosV)
const intListB = b.encode(intList, ints)
const intArrB = b.encode(intArr, ints)
const recListB = b.encode(recList, records)
const treeB = b.encode(tree, treeV)
const strListB = b.encode(strList, strs)
const txtB = b.encode(u8, txt)
const uKB = b.encode(uK, uKV)
const uTB = b.encode(uT, uTV)
const uKFB = b.encode(uKF, uKFV)
const uTFB = b.encode(uTF, uTFV)

// ---------------- benches ----------------

group('encode', () => {
  bench('utf8', () => b.encode(u8, txt))
  bench('struct', () => b.encode(fxd, fxdV))
  bench('struct+', () => b.encode(dyn, dynV))
  bench('list u32', () => b.encode(intList, ints))
  bench('array u32', () => b.encode(intArr, ints))
  bench('list struct', () => b.encode(recList, records))
  bench('tree', () => b.encode(tree, treeV))
  bench('union keyed', () => b.encode(uK, uKV))
  bench('union tagged', () => b.encode(uT, uTV))
  bench('union keyed.fixed', () => b.encode(uKF, uKFV))
  bench('union tagged.fixed', () => b.encode(uTF, uTFV))
})

group('decode', () => {
  bench('utf8', () => b.decode(u8, txtB))
  bench('struct', () => b.decode(fxd, fxdB))
  bench('struct+', () => b.decode(dyn, dynB))
  bench('list u32', () => b.decode(intList, intListB))
  bench('array u32', () => b.decode(intArr, intArrB))
  bench('list struct', () => b.decode(recList, recListB))
  bench('tree', () => b.decode(tree, treeB))
  bench('union keyed', () => b.decode(uK, uKB))
  bench('union tagged', () => b.decode(uT, uTB))
  bench('union keyed.fixed', () => b.decode(uKF, uKFB))
  bench('union tagged.fixed', () => b.decode(uTF, uTFB))
})

const Lfxd = b.lens(fxd)
const LdynPos = b.lens(dynPos)
const Larr = b.lens(intArr)
const Llist = b.lens(intList)
const Lstr = b.lens(strList)

group('lens read', () => {
  bench('field@static', () => Lfxd.a.$read(fxdB))
  bench('field@dyn', () => LdynPos.score.$read(dynPosB))
  bench('array.at', () => Larr.at(500).$read(intArrB))
  bench('list.bind+at', () => Llist.bind(intListB).at(500))
  bench('list.bind+at*', () => Lstr.bind(strListB).at(2))
})

group('lens write', () => {
  bench('field@static', () => Lfxd.a.$write(fxdB, 7))
  bench('field@dyn', () => LdynPos.score.$write(dynPosB, 7))
  bench('array.at', () => Larr.at(500).$write(intArrB, 7))
})

await run({ format: process.env['BENCH_JSON'] ? { json: { samples: false } } : 'mitata' })
