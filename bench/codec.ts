import { run, bench, group, do_not_optimize } from 'mitata'
import { parseArgs } from 'node:util'
import { arb, generate } from '../dev/index.js'
import * as t from '../src/index.js'

type Case = { name: string; codec: t.Codec<any>; value: any }
const cases: Case[] = [
  { name: 'bool', codec: t.bool(), value: arb.bool() },
  // { name: 'u8', codec: t.u8(), value: arb.u8() },
  // { name: 'i8', codec: t.i8(), value: arb.i8() },
  // { name: 'u16', codec: t.u16(), value: arb.u16() },
  // { name: 'i16', codec: t.i16(), value: arb.i16() },
  // { name: 'f16', codec: t.f16(), value: arb.f16() },
  // { name: 'u32', codec: t.u32(), value: arb.u32() },
  // { name: 'i32', codec: t.i32(), value: arb.i32() },
  // { name: 'f32', codec: t.f32(), value: arb.f32() },
  // { name: 'u64', codec: t.u64(), value: arb.u64() },
  // { name: 'i64', codec: t.i64(), value: arb.i64() },
  // { name: 'f64', codec: t.f64(), value: arb.f64() },
  // { name: 'uint', codec: t.uint(), value: arb.varint() },

  // { name: 'str:short', codec: t.str(), value: arb.str({ minLength: 64, maxLength: 128 }) },
  // { name: 'str:medium', codec: t.str(), value: arb.str({ minLength: 1024, maxLength: 1024 }) },
  // { name: 'str:long', codec: t.str(), value: arb.str({ minLength: 1024 * 1024, maxLength: 1024 * 1024 * 1024 }) },
  // { name: 'bytes:short', codec: t.bytes(), value: arb.bytes({ minLength: 64, maxLength: 128 }) },
  // { name: 'bytes:medium', codec: t.bytes(), value: arb.bytes({ minLength: 1024, maxLength: 1024 * 1024 }) },
  // { name: 'bytes:long', codec: t.bytes(), value: arb.bytes({ minLength: 1024 * 1024, maxLength: 1024 * 1024 * 1024 }) },
]

const all = cases
  .map(({ name, codec, value }) => {
    const all: { name: string; run: () => void }[] = []
    const v = generate(value)

    const rw = t.compile(codec, { mode: 'runtime', target: 'web' })
    const rwe = rw.encode(v)
    const rj = t.compile(codec, { mode: 'runtime', target: 'node' })
    const rje = rj.encode(v)
    const jw = t.compile(codec, { mode: 'jit', target: 'web' })
    const jwe = jw.encode(v)
    const jj = t.compile(codec, { mode: 'jit', target: 'node' })
    const jje = jj.encode(v)

    all.push({ name: `(${name}) encode:jit:web`, run: () => do_not_optimize(jw.encode(v)) })
    all.push({ name: `(${name}) encode:jit:node`, run: () => do_not_optimize(jj.encode(v)) })
    all.push({ name: `(${name}) encode:runtime:web`, run: () => do_not_optimize(rw.encode(v)) })
    all.push({ name: `(${name}) encode:runtime:node`, run: () => do_not_optimize(rj.encode(v)) })

    all.push({ name: `(${name}) decode:jit:web`, run: () => do_not_optimize(jw.decode(jwe)) })
    all.push({ name: `(${name}) decode:jit:node`, run: () => do_not_optimize(jj.decode(jje)) })
    all.push({ name: `(${name}) decode:runtime:web`, run: () => do_not_optimize(rw.decode(rwe)) })
    all.push({ name: `(${name}) decode:runtime:node`, run: () => do_not_optimize(rj.decode(rje)) })

    return all
  })
  .flat()

all.forEach(({ name, run }) => bench(name, run).gc('inner'))

const args = parseArgs({ options: { format: { type: 'string', short: 'f' }, include: { type: 'string', short: 'i' } } })

const format =
  (process.env['BENCH_FORMAT'] || args.values.format || undefined) === 'json'
    ? { json: { samples: false, debug: false } }
    : ((process.env['BENCH_FORMAT'] || args.values.format || undefined) as any)

const filter = args.values.include ? new RegExp(args.values.include) : undefined

if (filter) await run({ format, filter })
else await run({ format })
