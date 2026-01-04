import {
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
import { stmt, let_, const_, withDebug } from '../../jit/index.js'
import { ctx } from '../../error.js'

type InferTuple<S extends Codec<any>[]> = { [K in keyof S]: S[K] extends Codec<infer U> ? U : never }

export type FixedSizeTuple<S extends Codec<any>[]> = FixedSize<InferTuple<S>> & { shape: S }
export type Tuple<S extends Codec<any>[]> = Codec<InferTuple<S>> & { shape: S }

const computeFixedSize = (s: Codec<any>[]) => {
  let isFixed = true
  let size = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (isFixed && isFixedSize(c)) {
      size += c.size
    } else isFixed = false
  }
  return { isFixed, size }
}

export const tuple_web_sizer =
  <S extends Codec<any>[]>(s: S): Sizer<InferTuple<S>, RuntimeCursor> =>
  (o) => {
    const { isFixed, size } = computeFixedSize(s)
    if (isFixed) return () => size

    const sizers = s.map((c) => (c.s ? c.s(o) : null))
    return (c, val) => {
      let sum = 0
      for (let i = 0; i < s.length; i++) {
        const codec = s[i]!
        if (isFixedSize(codec)) sum += codec.size
        else sum += sizers[i]!(c, val[i])
      }
      return sum
    }
  }

export const tuple_web_jit_sizer =
  <S extends Codec<any>[]>(s: S): JitSizer =>
  (o) => {
    const { isFixed, size } = computeFixedSize(s)
    if (isFixed) {
      return function* () {
        return `${size}`
      }
    }

    const sizers = s.map((c) => (c.js ? c.js(o) : null))
    return function* (c, val) {
      const sum = yield* let_('sum', '0')
      for (let i = 0; i < s.length; i++) {
        const codec = s[i]!
        if (isFixedSize(codec)) {
          yield* stmt`${sum} += ${codec.size}`
        } else {
          const itemSize = yield* sizers[i]!(c, `${val}[${i}]`)
          yield* stmt`${sum} += ${itemSize}`
        }
      }
      return sum
    }
  }

export const tuple_web_reader =
  <S extends Codec<any>[]>(s: S): Reader<InferTuple<S>, RuntimeCursor> =>
  (o) => {
    const readers = s.map((c) => c.wr!(o))
    return (c) => {
      const res = new Array(s.length)
      for (let i = 0; i < s.length; i++) {
        if (o.debug) res[i] = ctx(i, () => readers[i]!(c))
        else res[i] = readers[i]!(c)
      }
      return res as InferTuple<S>
    }
  }

export const tuple_web_writer =
  <S extends Codec<any>[]>(s: S): Writer<InferTuple<S>, RuntimeCursor> =>
  (o) => {
    const writers = s.map((c) => c.ww!(o))
    return (c, val) => {
      for (let i = 0; i < s.length; i++) {
        if (o.debug) ctx(i, () => writers[i]!(c, val[i]))
        else writers[i]!(c, val[i])
      }
    }
  }

export const tuple_web_jit_reader =
  <S extends Codec<any>[]>(s: S): JitReader =>
  (o) => {
    const readers = s.map((c) => c.jwr!(o))
    return function* (c) {
      const res = yield* const_('res', `new Array(${s.length})`)

      for (let i = 0; i < readers.length; i++) {
        const val = yield* readers[i]!(c)
        yield* withDebug(o, i, function* () {
          yield* stmt`${res}[${i}] = ${val}`
        })
      }
      return res
    }
  }

export const tuple_web_jit_writer =
  <S extends Codec<any>[]>(s: S): JitWriter =>
  (o) => {
    const writers = s.map((c) => c.jww!(o))
    return function* (c, val) {
      for (let i = 0; i < writers.length; i++) {
        yield* withDebug(o, i, function* () {
          yield* writers[i]!(c, `${val}[${i}]`)
        })
      }
    }
  }

export const tuple_node_sizer = tuple_web_sizer
export const tuple_node_jit_sizer = tuple_web_jit_sizer

export const tuple_node_reader =
  <S extends Codec<any>[]>(s: S): Reader<InferTuple<S>, RuntimeCursor> =>
  (o) => {
    const readers = s.map((c) => c.nr!(o))
    return (c) => {
      const res = new Array(s.length)
      for (let i = 0; i < s.length; i++) {
        if (o.debug) res[i] = ctx(i, () => readers[i]!(c))
        else res[i] = readers[i]!(c)
      }
      return res as InferTuple<S>
    }
  }

export const tuple_node_writer =
  <S extends Codec<any>[]>(s: S): Writer<InferTuple<S>, RuntimeCursor> =>
  (o) => {
    const writers = s.map((c) => c.nw!(o))
    return (c, val) => {
      for (let i = 0; i < s.length; i++) {
        if (o.debug) ctx(i, () => writers[i]!(c, val[i]))
        else writers[i]!(c, val[i])
      }
    }
  }

export const tuple_node_jit_reader =
  <S extends Codec<any>[]>(s: S): JitReader =>
  (o) => {
    const readers = s.map((c) => c.jnr!(o))
    return function* (c) {
      const res = yield* const_('res', `new Array(${s.length})`)

      for (let i = 0; i < readers.length; i++) {
        const val = yield* readers[i]!(c)
        yield* withDebug(o, i, function* () {
          yield* stmt`${res}[${i}] = ${val}`
        })
      }
      return res
    }
  }

export const tuple_node_jit_writer =
  <S extends Codec<any>[]>(s: S): JitWriter =>
  (o) => {
    const writers = s.map((c) => c.jnw!(o))
    return function* (c, val) {
      for (let i = 0; i < writers.length; i++) {
        yield* withDebug(o, i, function* () {
          yield* writers[i]!(c, `${val}[${i}]`)
        })
      }
    }
  }
