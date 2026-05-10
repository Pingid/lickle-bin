import type * as C from './codec.js'
import { DecodeOpts, encodeInto, reader } from './rw.js'

export type Viewable =
  | C.Shape<'struct', Record<string, C.Sized<any, any>>>
  | C.Shape<'array', { size: number; item: C.Sized<any, any> }>
  | C.Shape<'tuple', C.Sized<any, any>[]>
  | C.Shape<'list', { item: C.Sized<any>; len: C.Codec<number> }>

export const view: {
  <T extends Viewable>(codec: T, buf: Uint8Array, offset?: DecodeOpts): C.Decoded<T>
  <T extends Viewable>(codec: T): (buf: Uint8Array, offset?: DecodeOpts) => C.Decoded<T>
} = (codec: any, buf?: Uint8Array, offset?: DecodeOpts) => {
  if (buf) {
    const layout = getLayout(codec)
    return bindLayout(layout, buf, getOpts(offset))
  }
  const layout = getLayout(codec)
  return (buf: Uint8Array, offset?: DecodeOpts): any => bindLayout(layout, buf, getOpts(offset)) as any
}

type Opts = { offset: number; trace: boolean }
const getOpts = (opts?: DecodeOpts): Opts =>
  typeof opts === 'number' ? { offset: opts, trace: false } : { offset: opts?.offset ?? 0, trace: opts?.trace ?? false }

const bindLayout = (layout: Layout, buf: Uint8Array, opts: Opts): any => {
  if (layout.kind === 'leaf') return layout.codec.d(reader(buf, { ...opts, offset: opts.offset + layout.at }))

  if (layout.kind === 'list') {
    const r = reader(buf, { ...opts, offset: opts.offset + layout.at })
    const len = layout.len.d(r)
    const start = r.pos
    return new Proxy(new Array(len), {
      get(_, p) {
        const i = typeof p === 'string' ? +p : p
        if (typeof i === 'number' && i >= 0 && i < len)
          return bindLayout(layout.layout, buf, { ...opts, offset: opts.offset + start + i * layout.item.s })
        return Reflect.get(_, p)
      },
      set(_, p, value) {
        const i = typeof p === 'string' ? +p : p
        if (typeof i === 'number' && i >= 0 && i < len)
          return (
            bindSet(layout.layout, buf, { ...opts, offset: opts.offset + start + i * layout.item.s }, value),
            true
          )
        return Reflect.set(_, p, value)
      },
    })
  }

  if (layout.kind === 'indexed' && layout.fields.size > 12) {
    return new Proxy(new Array(layout.fields.size), {
      get(_, p) {
        const i = typeof p === 'string' ? +p : p
        if (typeof i === 'number' && i >= 0 && i < layout.fields.size)
          return bindLayout(layout.fields.get(String(i))!, buf, opts)
        return Reflect.get(_, p)
      },
      set(_, p, value) {
        const i = typeof p === 'string' ? +p : p
        if (typeof i === 'number' && i >= 0 && i < layout.fields.size)
          return (bindSet(layout.fields.get(String(i))!, buf, opts, value), true)
        return Reflect.set(_, p, value)
      },
    })
  }

  const target: any = layout.kind === 'struct' ? {} : []
  for (const [k, child] of layout.fields) {
    Object.defineProperty(target, k, {
      get: () => bindLayout(child, buf, opts),
      set: (v) => bindSet(child, buf, opts, v),
      enumerable: true,
      configurable: true,
    })
  }

  return target
}

const bindSet = (layout: Layout, buf: Uint8Array, opts: Opts, value: any): void => {
  if (layout.kind === 'leaf') {
    encodeInto(layout.codec, value, buf, opts.offset + layout.at)
    return
  }
  if (layout.kind === 'indexed' && value.length !== layout.fields.size) {
    throw new RangeError(`Expected array of length ${layout.fields.size}, got ${value.length}`)
  }
  if (layout.kind === 'list') {
    const r = reader(buf, { ...opts, offset: opts.offset + layout.at })
    const len = layout.len.d(r)
    const dataStart = r.pos

    if (Array.isArray(value)) {
      if (value.length !== len)
        throw new RangeError(`Cannot resize list in place: expected ${len}, got ${value.length}`)
      for (let i = 0; i < len; i++) encodeInto(layout.item, value[i], buf, dataStart + i * layout.item.s)
    } else if (typeof value === 'object' && value !== null) {
      // partial write — same as indexed
      for (let i = 0; i < len; i++) {
        if (i in value) encodeInto(layout.item, value[i], buf, dataStart + i * layout.item.s)
      }
    }
    return
  }
  if (typeof value === 'object' && value !== null) {
    for (const [k, child] of layout.fields) {
      if (k in value) bindSet(child, buf, opts, value[k])
    }
  }
}

const layoutCache = new WeakMap<object, Layout>()
const getLayout = (codec: Viewable | C.Sized<any>) =>
  layoutCache.get(codec) ?? (layoutCache.set(codec, buildLayout(codec)), layoutCache.get(codec)!)

type Layout =
  | { kind: 'leaf'; codec: C.Sized<any>; at: number }
  | { kind: 'struct'; fields: Map<string, Layout> }
  | { kind: 'indexed'; fields: Map<string, Layout> }
  | { kind: 'list'; item: C.Sized<any>; layout: Layout; len: C.Codec<number>; at: number }

const buildLayout = (codec: Viewable | C.Sized<any>, at = 0): Layout => {
  if (!('kind' in codec)) return { kind: 'leaf', codec, at }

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
      const fields = new Map<string, Layout>()
      for (let i = 0; i < codec.shape.size; i++)
        fields.set(String(i), buildLayout(codec.shape.item, at + i * codec.shape.item.s))
      return { kind: 'indexed', fields }
    }
    case 'list':
      return { kind: 'list', item: codec.shape.item, layout: buildLayout(codec.shape.item), len: codec.shape.len, at }
  }
}
