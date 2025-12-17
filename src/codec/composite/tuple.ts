import {
  codec,
  isFixedSize,
  Codec,
  FixedSize,
  Reader,
  RuntimeCursor,
  Writer,
  JitReader,
  JitWriter,
  Sizer,
  JitSizer,
} from '../../types.js'
import { ctx } from '../../error.js'
import { stmt, ref, indent, emit, let_, const_ } from '../../jit/index.js'

type InferTuple<S extends Codec<any>[]> = { [K in keyof S]: S[K] extends Codec<infer U> ? U : never }

export type FixedSizeTuple<S extends Codec<any>[]> = FixedSize<InferTuple<S>> & { shape: S }
export type Tuple<S extends Codec<any>[]> = Codec<InferTuple<S>> & { shape: S }

type TupleFactory = {
  <const S extends FixedSize<any>[]>(shape: S): FixedSizeTuple<S>
  <const S extends Codec<any>[]>(shape: S): Tuple<S>
}

export const tuple: TupleFactory = (s: any) => {
  let isFixed = true
  let size = 0

  for (let i = 0; i < s.length; i++) {
    if (isFixed && isFixedSize(s[i])) {
      size += s[i].size
    } else isFixed = false
  }

  const sizer: Sizer<any, RuntimeCursor> = (o) => {
    const sizers = s.map((c: Codec<any>) => (c.s ? c.s(o) : null))
    return (c, val) => {
      let sum = 0
      for (let i = 0; i < s.length; i++) {
        if (isFixedSize(s[i])) sum += s[i].size
        else sum += sizers[i]!(c, val[i])
      }
      return sum
    }
  }

  const js: JitSizer = (o) => {
    const sizers = s.map((c: Codec<any>) => (c.js ? c.js(o) : null))
    return function* (c, val) {
      const sum = yield* let_('sum', '0')
      for (let i = 0; i < s.length; i++) {
        if (isFixedSize(s[i])) {
          yield* stmt`${sum} += ${s[i].size}`
        } else {
          const itemSize = yield* sizers[i]!(c, `${val}[${i}]`)
          yield* stmt`${sum} += ${itemSize}`
        }
      }
      return sum
    }
  }

  const rr: Reader<any, RuntimeCursor> = (o) => {
    const readers = s.map((c: Codec<any>) => (o.target === 'node' ? c.nr!(o) : c.wr!(o)))
    return (c) => {
      const res = new Array(s.length)
      for (let i = 0; i < s.length; i++) {
        if (o.debug) res[i] = ctx(i, () => readers[i]!(c))
        else res[i] = readers[i]!(c)
      }
      return res
    }
  }

  const rw: Writer<any, RuntimeCursor> = (o) => {
    const writers = s.map((c: Codec<any>) => (o.target === 'node' ? c.nw!(o) : c.ww!(o)))
    return (c, val) => {
      for (let i = 0; i < s.length; i++) {
        if (o.debug) ctx(i, () => writers[i]!(c, val[i]))
        else writers[i]!(c, val[i])
      }
    }
  }

  const jr: JitReader = (o) => {
    const readers = s.map((c: Codec<any>) => (o.target === 'node' ? c.jnr!(o) : c.jwr!(o)))
    return function* (c) {
      const v = yield* const_('v', `new Array(${s.length})`)
      for (let i = 0; i < s.length; i++) {
        const val = yield* readers[i]!(c)
        if (o.debug) yield* stmt`${yield* ref(ctx)}(${i}, () => ${v}[${i}] = ${val})`
        else yield* stmt`${v}[${i}] = ${val}`
      }
      return v
    }
  }

  const jw: JitWriter = (o) => {
    const writers = s.map((c: Codec<any>) => (o.target === 'node' ? c.jnw!(o) : c.jww!(o)))
    return function* (c, val) {
      for (let i = 0; i < s.length; i++) {
        if (o.debug) {
          yield* emit(`${yield* ref(ctx)}(${i}, () => {`)
          yield* indent(writers[i]!(c, `${val}[${i}]`))
          yield* emit('});')
        } else {
          yield* writers[i]!(c, `${val}[${i}]`)
        }
      }
    }
  }

  return codec({
    name: 'tuple',
    shape: s,
    size: isFixed ? size : undefined,
    s: sizer,
    js,
    wr: rr,
    ww: rw,
    nr: rr,
    nw: rw,
    jwr: jr,
    jww: jw,
    jnr: jr,
    jnw: jw,
  }) as any
}
