import { Codec, Cursor, JitReader, JitSizer, JitWriter, Reader, Sizer, Writer, isFixedSize } from '../../types.js'
import { const_, if_, else_, let_, stmt, withDebug } from '../../jit/index.js'

export type Option<T> = T | null | undefined

const isPresent = (v: unknown): boolean => v !== null && v !== undefined

const innerSizer = <T>(inner: Codec<T>, o: any): ((c: Cursor, v: T) => number) =>
  isFixedSize(inner) ? () => (inner as any).size : inner.s!(o)

export const option_web_sizer =
  <T>(inner: Codec<T>): Sizer<Option<T>, Cursor> =>
  (o) => {
    const sz = innerSizer(inner, o)
    return (c, v) => (isPresent(v) ? 1 + sz(c, v as T) : 1)
  }

export const option_web_jit_sizer =
  <T>(inner: Codec<T>): JitSizer =>
  (o) => {
    const innerJs = isFixedSize(inner) ? null : inner.js!(o)
    const fixedSize = isFixedSize(inner) ? (inner as any).size : null
    return function* (c, v) {
      const sum = yield* let_('sum', '1')
      yield* if_(`${v} != null`, function* () {
        if (fixedSize !== null) yield* stmt`${sum} += ${fixedSize}`
        else yield* stmt`${sum} += ${yield* innerJs!(c, v)}`
      })
      return sum
    }
  }

const makeReader =
  <T>(inner: Codec<T>, key: 'wr' | 'nr'): Reader<Option<T>, Cursor> =>
  (o) => {
    const r = inner[key]!(o)
    return (c) => (c.buf[c.pos++] === 0 ? null : r(c))
  }

const makeWriter =
  <T>(inner: Codec<T>, key: 'ww' | 'nw'): Writer<Option<T>, Cursor> =>
  (o) => {
    const w = inner[key]!(o)
    return (c, v) => {
      if (isPresent(v)) {
        c.buf[c.pos++] = 1
        w(c, v as T)
      } else c.buf[c.pos++] = 0
    }
  }

const makeJitReader =
  <T>(inner: Codec<T>, key: 'jwr' | 'jnr'): JitReader =>
  (o) => {
    const r = inner[key]!(o)
    return function* (c) {
      const tag = yield* const_('tag', `${c.buf}[${c.offset()}]`)
      c.advance(1)
      c.flush()
      const res = yield* let_('res', 'null')
      yield* if_(`${tag} === 1`, function* () {
        yield* withDebug(o, 'value', function* () {
          yield* stmt`${res} = ${yield* r(c)}`
        })
      })
      return res
    }
  }

const makeJitWriter =
  <T>(inner: Codec<T>, key: 'jww' | 'jnw'): JitWriter =>
  (o) => {
    const w = inner[key]!(o)
    return function* (c, v) {
      c.flush()
      yield* if_(`${v} != null`, function* () {
        yield* stmt`${c.buf}[${c.offset()}] = 1`
        c.advance(1)
        yield* withDebug(o, 'value', function* () {
          yield* w(c, v)
        })
      })
      yield* else_(function* () {
        yield* stmt`${c.buf}[${c.offset()}] = 0`
        c.advance(1)
      })
    }
  }

export const option_web_reader = <T>(inner: Codec<T>) => makeReader(inner, 'wr')
export const option_web_writer = <T>(inner: Codec<T>) => makeWriter(inner, 'ww')
export const option_web_jit_reader = <T>(inner: Codec<T>) => makeJitReader(inner, 'jwr')
export const option_web_jit_writer = <T>(inner: Codec<T>) => makeJitWriter(inner, 'jww')

export const option_node_sizer = option_web_sizer
export const option_node_jit_sizer = option_web_jit_sizer
export const option_node_reader = <T>(inner: Codec<T>) => makeReader(inner, 'nr')
export const option_node_writer = <T>(inner: Codec<T>) => makeWriter(inner, 'nw')
export const option_node_jit_reader = <T>(inner: Codec<T>) => makeJitReader(inner, 'jnr')
export const option_node_jit_writer = <T>(inner: Codec<T>) => makeJitWriter(inner, 'jnw')
