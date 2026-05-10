import type * as T from './types.js'
import type * as C from './codec.js'
import { DecodeError, encodeInto, reader, type ReaderOptions } from './rw.js'

export type Viewable =
  | C.ListShape<T.Sized<any>>
  | C.ArrayShape
  | C.StructShape<Record<string, T.Sized<any, any>>>
  | C.TupleShape<T.Sized<any, any>[]>
  | C.SetShape<T.Sized<any>>

export const view: {
  <V extends Viewable>(codec: V, buf: Uint8Array, opts?: ReaderOptions | number): T.Decoded<V>
  <V extends Viewable>(codec: V): (buf: Uint8Array, opts?: ReaderOptions | number) => T.Decoded<V>
} = (codec: any, buf?: Uint8Array, opts?: ReaderOptions | number) => {
  const layout = getLayout(codec)
  if (buf) return bindLayout(layout, buf, getOpts(opts), [])
  return (buf: Uint8Array, opts?: ReaderOptions | number): any => bindLayout(layout, buf, getOpts(opts), [])
}

type Opts = { offset: number; trace: boolean }
type Path = (string | number)[]

const getOpts = (opts?: ReaderOptions | number): Opts =>
  typeof opts === 'number' ? { offset: opts, trace: false } : { offset: opts?.offset ?? 0, trace: opts?.trace ?? false }

const traceDecode = <T>(fn: () => T, path: Path, offset: number): T => {
  try {
    return fn()
  } catch (e) {
    if (e instanceof DecodeError) {
      e.path.unshift(...path)
      e._fmt()
      throw e
    }
    throw new DecodeError([...path], offset, e)
  }
}

const MUTATORS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'fill', 'sort', 'reverse', 'copyWithin'])
const PROXY_THRESHOLD = 12

const seqProxy = (len: number, get: (i: number) => any, set?: (i: number, v: any) => void) =>
  new Proxy(new Array(len), {
    get(target, p) {
      if (p === 'length') return len
      const i = typeof p === 'string' ? +p : NaN
      if (Number.isInteger(i) && i >= 0 && i < len) return get(i)
      if (typeof p === 'string' && MUTATORS.has(p)) throw new TypeError(`Cannot mutate view: '${p}' is not allowed`)
      return Reflect.get(target, p)
    },
    set(target, p, value) {
      if (!set) throw new TypeError(`Cannot mutate read-only set view`)
      const i = typeof p === 'string' ? +p : NaN
      if (Number.isInteger(i) && i >= 0 && i < len) {
        set(i, value)
        return true
      }
      return Reflect.set(target, p, value)
    },
  })

const bindLayout = (layout: Layout, buf: Uint8Array, opts: Opts, path: Path): any => {
  if (layout.kind === 'leaf') {
    const at = opts.offset + layout.at
    // The view manages its own trace; pass a plain reader and let `traceDecode`
    // wrap any RangeError / DecodeError from the codec with the view's path.
    const read = () => layout.codec.d(reader(buf, at))
    return opts.trace ? traceDecode(read, path, at) : read()
  }

  if (layout.kind === 'list' || layout.kind === 'set') {
    const at = opts.offset + layout.at
    const r = reader(buf, at)
    const len = opts.trace ? traceDecode(() => layout.len.d(r), path, at) : layout.len.d(r)
    const start = r.pos
    const itemOpts = (i: number): Opts => ({ ...opts, offset: opts.offset + start + i * layout.item.s })
    const canWrite = layout.kind === 'list'
    return seqProxy(
      len,
      (i) => bindLayout(layout.layout, buf, itemOpts(i), [...path, i]),
      canWrite ? (i, v) => bindSet(layout.layout, buf, itemOpts(i), v) : undefined,
    )
  }

  if (layout.kind === 'indexed') {
    const size = layout.fields.size
    const child = (i: number) => layout.fields.get(String(i))!
    if (size > PROXY_THRESHOLD) {
      return seqProxy(
        size,
        (i) => bindLayout(child(i), buf, opts, [...path, i]),
        (i, v) => bindSet(child(i), buf, opts, v),
      )
    }
  }

  const target: any = layout.kind === 'struct' ? {} : []
  const indexed = layout.kind === 'indexed'
  for (const [k, child] of layout.fields) {
    Object.defineProperty(target, k, {
      get: () => bindLayout(child, buf, opts, [...path, indexed ? +k : k]),
      set: (v) => bindSet(child, buf, opts, v),
      enumerable: true,
      configurable: true,
    })
  }
  return target
}

const bindSet = (layout: Layout, buf: Uint8Array, opts: Opts, value: any): void => {
  if (layout.kind === 'set') throw new TypeError(`Cannot mutate read-only set view`)

  if (layout.kind === 'leaf') {
    encodeInto(layout.codec, value, buf, opts.offset + layout.at)
    return
  }

  if (layout.kind === 'list') {
    const r = reader(buf, opts.offset + layout.at)
    const len = layout.len.d(r)
    const dataStart = r.pos
    if (Array.isArray(value)) {
      if (value.length !== len)
        throw new RangeError(`Cannot resize list in place: expected ${len}, got ${value.length}`)
      for (let i = 0; i < len; i++) encodeInto(layout.item, value[i], buf, dataStart + i * layout.item.s)
    } else if (typeof value === 'object' && value !== null) {
      for (let i = 0; i < len; i++)
        if (i in value) encodeInto(layout.item, value[i], buf, dataStart + i * layout.item.s)
    }
    return
  }

  if (layout.kind === 'indexed' && Array.isArray(value)) {
    if (value.length !== layout.fields.size)
      throw new RangeError(`Expected array of length ${layout.fields.size}, got ${value.length}`)
  }

  if (typeof value === 'object' && value !== null) {
    for (const [k, child] of layout.fields) {
      if (k in value) bindSet(child, buf, opts, value[k])
    }
  }
}

type Layout =
  | { kind: 'leaf'; codec: T.Sized<any>; at: number }
  | { kind: 'struct'; fields: Map<string, Layout> }
  | { kind: 'indexed'; fields: Map<string, Layout> }
  | { kind: 'list'; item: T.Sized<any>; layout: Layout; len: T.Codec<number>; at: number }
  | { kind: 'set'; item: T.Sized<any>; layout: Layout; len: T.Codec<number>; at: number }

const layoutCache = new WeakMap<object, Layout>()
const getLayout = (codec: Viewable | T.Sized<any>): Layout =>
  layoutCache.get(codec) ?? (layoutCache.set(codec, buildLayout(codec)), layoutCache.get(codec)!)

const buildLayout = (codec: Viewable | T.Sized<any>, at = 0): Layout => {
  if (!('kind' in codec)) return { kind: 'leaf', codec: codec as T.Sized<any>, at }

  switch (codec.kind) {
    case 'struct': {
      let off = at
      const fields = new Map<string, Layout>()
      for (const [k, c] of Object.entries(codec.shape)) {
        fields.set(k, buildLayout(c, off))
        off += c.s
      }
      return { kind: 'struct', fields }
    }
    case 'tuple': {
      let off = at
      const fields = new Map<string, Layout>()
      for (let i = 0; i < codec.shape.length; i++) {
        fields.set(String(i), buildLayout(codec.shape[i]!, off))
        off += codec.shape[i]!.s
      }
      return { kind: 'indexed', fields }
    }
    case 'array': {
      const { item, size } = codec.shape
      const fields = new Map<string, Layout>()
      for (let i = 0; i < size; i++) fields.set(String(i), buildLayout(item, at + i * item.s))
      return { kind: 'indexed', fields }
    }
    case 'list': {
      const { item, len } = codec.shape
      return { kind: 'list', item, layout: buildLayout(item), len, at }
    }
    case 'set': {
      const { item, len } = codec.shape
      return { kind: 'set', item, layout: buildLayout(item), len, at }
    }
  }
}
