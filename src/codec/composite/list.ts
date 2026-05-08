import { isFixedSize, Codec, Reader, Cursor, Writer, JitReader, JitWriter, Sizer, JitSizer } from '../../types.js'
import {
  uint_web_reader,
  uint_web_writer,
  uint_node_reader,
  uint_node_writer,
  uint_web_jit_reader,
  uint_web_jit_writer,
  uint_node_jit_reader,
  uint_node_jit_writer,
  uint_web_sizer,
  uint_web_jit_sizer,
  uint_node_sizer,
  uint_node_jit_sizer,
} from '../primitive/uint.js'
import { stmt, forIndex, let_, if_, panic, withDebug } from '../../jit/index.js'
import { ctx, ErrorCode, fail } from '../../error.js'

export type ListOptions = { length?: Codec<number> }

export const list_web_sizer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Sizer<T[], Cursor> =>
  (o) => {
    const lenSizer = opts.length
      ? isFixedSize(opts.length)
        ? () => (opts.length as any).size
        : opts.length.s!(o)
      : uint_web_sizer()(o)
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

export const list_web_jit_sizer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitSizer =>
  (o) => {
    const lenFixedSize = opts.length && isFixedSize(opts.length) ? (opts.length as any).size : null
    const lenJitSizer = lenFixedSize === null ? (opts.length?.js ? opts.length.js(o) : uint_web_jit_sizer()(o)) : null
    const innerJitSizer = inner.js ? inner.js(o) : null
    const innerFixedSize = isFixedSize(inner) ? inner.size : null

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)
      const sizeInit = lenFixedSize !== null ? String(lenFixedSize) : yield* lenJitSizer!(c, len)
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

export const list_web_reader =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Reader<T[], Cursor> =>
  (o) => {
    const lenReader = opts.length?.wr ? opts.length?.wr(o) : uint_web_reader()(o)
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

export const list_web_writer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Writer<T[], Cursor> =>
  (o) => {
    const lenWriter = opts.length?.ww ? opts.length?.ww(o) : uint_web_writer()(o)
    const innerWriter = inner.ww!(o)
    return (c, val) => {
      const len = val.length
      if (o.maxListLength !== Infinity && len > o.maxListLength) {
        fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
      }
      lenWriter(c, len)
      for (let i = 0; i < len; i++) {
        if (o.debug) ctx(i, () => innerWriter(c, val[i]!))
        else innerWriter(c, val[i]!)
      }
    }
  }

export const list_web_jit_reader =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitReader =>
  (o) => {
    const lenReader = opts.length?.jwr ? opts.length?.jwr(o) : uint_web_jit_reader()(o)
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

export const list_web_jit_writer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitWriter =>
  (o) => {
    const lenWriter = opts.length?.jww ? opts.length?.jww(o) : uint_web_jit_writer()(o)
    const innerWriter = inner.jww!(o)

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)

      if (o.maxListLength !== Infinity) {
        yield* if_(`${len} > ${o.maxListLength}`, function* () {
          yield* panic(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
        })
      }

      yield* lenWriter(c, len)

      yield* forIndex(len, function* (i) {
        yield* withDebug(o, i, function* () {
          yield* innerWriter(c, `${val}[${i}]`)
        })
      })
    }
  }

export const list_node_sizer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Sizer<T[], Cursor> =>
  (o) => {
    const lenSizer = opts.length
      ? isFixedSize(opts.length)
        ? () => (opts.length as any).size
        : opts.length.s!(o)
      : uint_node_sizer()(o)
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

export const list_node_jit_sizer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitSizer =>
  (o) => {
    const lenFixedSize = opts.length && isFixedSize(opts.length) ? (opts.length as any).size : null
    const lenJitSizer = lenFixedSize === null ? (opts.length?.js ? opts.length.js(o) : uint_node_jit_sizer()(o)) : null
    const innerJitSizer = inner.js ? inner.js(o) : null
    const innerFixedSize = isFixedSize(inner) ? inner.size : null

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)
      const sizeInit = lenFixedSize !== null ? String(lenFixedSize) : yield* lenJitSizer!(c, len)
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

export const list_node_reader =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Reader<T[], Cursor> =>
  (o) => {
    const lenReader = opts.length?.nr ? opts.length?.nr(o) : uint_node_reader()(o)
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

export const list_node_writer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): Writer<T[], Cursor> =>
  (o) => {
    const lenWriter = opts.length?.nw ? opts.length?.nw(o) : uint_node_writer()(o)
    const innerWriter = inner.nw!(o)

    return (c, val) => {
      const len = val.length
      if (o.maxListLength !== Infinity && len > o.maxListLength) {
        fail(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
      }
      lenWriter(c, len)
      for (let i = 0; i < len; i++) {
        if (o.debug) ctx(i, () => innerWriter(c, val[i]!))
        else innerWriter(c, val[i]!)
      }
    }
  }

export const list_node_jit_reader =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitReader =>
  (o) => {
    const lenReader = opts.length?.jnr ? opts.length?.jnr(o) : uint_node_jit_reader()(o)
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

export const list_node_jit_writer =
  <T>(inner: Codec<T>, opts: ListOptions = {}): JitWriter =>
  (o) => {
    const lenWriter = opts.length?.jnw ? opts.length?.jnw(o) : uint_node_jit_writer()(o)
    const innerWriter = inner.jnw!(o)

    return function* (c, val) {
      const len = yield* let_('len', `${val}.length`)

      if (o.maxListLength !== Infinity) {
        yield* if_(`${len} > ${o.maxListLength}`, function* () {
          yield* panic(ErrorCode.OVERFLOW, `List length ${len} exceeds max ${o.maxListLength}`)
        })
      }

      yield* lenWriter(c, len)

      yield* forIndex(len, function* (i) {
        yield* withDebug(o, i, function* () {
          yield* innerWriter(c, `${val}[${i}]`)
        })
      })
    }
  }
