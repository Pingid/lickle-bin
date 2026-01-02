import {
  isFixedSize,
  Codec,
  Reader,
  RuntimeCursor,
  Writer,
  JitReader,
  JitWriter,
  Sizer,
  JitSizer,
} from '../../types.js'
import { uintwr, uintww, uintnr, uintnw, uintjwr, uintjww, uintjnr, uintjnw, uints, uintjs } from '../primitive/uint.js'
import { stmt, forIndex, let_, if_, panic, withDebug } from '../../jit/index.js'
import { ctx, ErrorCode, fail } from '../../error.js'

export type ListOptions = { length?: Codec<number> }

export const lists =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Sizer<T[], RuntimeCursor> =>
  (o) => {
    const lenSizer = opts.length
      ? isFixedSize(opts.length)
        ? () => (opts.length as any).size
        : opts.length.s!(o)
      : uints()(o)
    const innerSizer = inner.s ? inner.s(o) : null
    const innerFixedSize = isFixedSize(inner) ? inner.size : null

    return (c, val) => {
      let size = lenSizer!(c, val.length)
      if (innerFixedSize !== null) {
        size += val.length * innerFixedSize
      } else if (innerSizer) {
        for (let i = 0; i < val.length; i++) {
          size += innerSizer(c, val[i]!)
        }
      }
      return size
    }
  }

export const listjs =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitSizer =>
  (o) => {
    const lenFixedSize = opts.length && isFixedSize(opts.length) ? (opts.length as any).size : null
    const lenJitSizer = lenFixedSize === null ? (opts.length?.js ? opts.length.js(o) : uintjs()(o)) : null
    const innerJitSizer = inner.js ? inner.js(o) : null
    const innerFixedSize = isFixedSize(inner) ? inner.size : null

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)
      const sizeInit = lenFixedSize !== null ? String(lenFixedSize) : (yield* lenJitSizer!(c, len))
      const size = yield* let_('size', sizeInit)

      if (innerFixedSize !== null) {
        yield* stmt`${size} += ${len} * ${innerFixedSize}`
      } else if (innerJitSizer) {
        yield* forIndex(len, function* (i) {
          const itemSize = yield* innerJitSizer(c, `${val}[${i}]`)
          yield* stmt`${size} += ${itemSize}`
        })
      }
      return size
    }
  }

export const listwr =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Reader<T[], RuntimeCursor> =>
  (o) => {
    const lenReader = opts.length?.wr ? opts.length?.wr(o) : uintwr()(o)
    const innerReader = inner.wr!(o)

    return (c) => {
      const len = lenReader(c)
      if (o.maxListLength !== Infinity && len > o.maxListLength) {
        fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
      }
      const arr = new Array(len)
      for (let i = 0; i < len; i++) {
        if (o.debug) arr[i] = ctx(i, () => innerReader(c))
        else arr[i] = innerReader(c)
      }
      return arr
    }
  }

export const listnr =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Reader<T[], RuntimeCursor> =>
  (o) => {
    const lenReader = opts.length?.nr ? opts.length?.nr(o) : uintnr()(o)
    const innerReader = inner.nr!(o)

    return (c) => {
      const len = lenReader(c)
      if (o.maxListLength !== Infinity && len > o.maxListLength) {
        fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
      }
      const arr = new Array(len)
      for (let i = 0; i < len; i++) {
        if (o.debug) arr[i] = ctx(i, () => innerReader(c))
        else arr[i] = innerReader(c)
      }
      return arr
    }
  }

export const listww =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Writer<T[], RuntimeCursor> =>
  (o) => {
    const lenWriter = opts.length?.ww ? opts.length?.ww(o) : uintww()(o)
    const innerWriter = inner.ww!(o)
    return (c, val) => {
      const len = val.length
      lenWriter(c, len)
      for (let i = 0; i < len; i++) {
        if (o.debug) ctx(i, () => innerWriter(c, val[i]!))
        else innerWriter(c, val[i]!)
      }
    }
  }

export const listnw =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Writer<T[], RuntimeCursor> =>
  (o) => {
    const lenWriter = opts.length?.nw ? opts.length?.nw(o) : uintnw()(o)
    const innerWriter = inner.nw!(o)

    return (c, val) => {
      const len = val.length
      lenWriter(c, len)
      for (let i = 0; i < len; i++) {
        if (o.debug) ctx(i, () => innerWriter(c, val[i]!))
        else innerWriter(c, val[i]!)
      }
    }
  }

export const listjwr =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitReader =>
  (o) => {
    const lenReader = opts.length?.jwr ? opts.length?.jwr(o) : uintjwr()(o)
    const innerReader = inner.jwr!(o)

    return function* (c) {
      const len = yield* let_('len', yield* lenReader(c))

      if (o.maxListLength !== Infinity) {
        yield* if_(`${len} > ${o.maxListLength}`, function* () {
          yield* panic(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
        })
      }

      const arr = yield* let_('arr', `new Array(${len})`)

      yield* forIndex(len, function* (i) {
        const val = yield* innerReader(c)
        yield* withDebug(o, i, function* () {
          yield* stmt`${arr}[${i}] = ${val}`
        })
      })

      return arr
    }
  }

export const listjnr =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitReader =>
  (o) => {
    const lenReader = opts.length?.jnr ? opts.length?.jnr(o) : uintjnr()(o)
    const innerReader = inner.jnr!(o)

    return function* (c) {
      const len = yield* let_('len', yield* lenReader(c))

      if (o.maxListLength !== Infinity) {
        yield* if_(`${len} > ${o.maxListLength}`, function* () {
          yield* panic(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
        })
      }

      const arr = yield* let_('arr', `new Array(${len})`)

      yield* forIndex(len, function* (i) {
        const val = yield* innerReader(c)
        yield* withDebug(o, i, function* () {
          yield* stmt`${arr}[${i}] = ${val}`
        })
      })

      return arr
    }
  }

export const listjww =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitWriter =>
  (o) => {
    const lenWriter = opts.length?.jww ? opts.length?.jww(o) : uintjww()(o)
    const innerWriter = inner.jww!(o)

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)
      yield* lenWriter(c, len)

      yield* forIndex(len, function* (i) {
        yield* withDebug(o, i, function* () {
          yield* innerWriter(c, `${val}[${i}]`)
        })
      })
    }
  }

export const listjnw =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitWriter =>
  (o) => {
    const lenWriter = opts.length?.jnw ? opts.length?.jnw(o) : uintjnw()(o)
    const innerWriter = inner.jnw!(o)

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)
      yield* lenWriter(c, len)

      yield* forIndex(len, function* (i) {
        yield* withDebug(o, i, function* () {
          yield* innerWriter(c, `${val}[${i}]`)
        })
      })
    }
  }
