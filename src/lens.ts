import { decode, encode } from './rw.js'
import * as L from './lib/index.js'

/** Build a lens tree mirroring `codec`'s shape for random-access read/write at fixed offsets. */
export const lens: {
  <X extends LenseShapes>(codec: X): Lens<X>
  <X extends L.Codec<any, any> & { shape?: undefined }>(codec: X): Lens<X>
} = <X extends LenseShapes>(codec: X): Lens<X> => {
  // Two-level cache: per-buffer, per-codec, keyed by start offset.
  // Codec-level keying matters because list/set bind reads the length codec at the
  // same offset the list codec itself starts — without it the entries collide.
  const cache = new WeakMap<Uint8Array, Map<L.Codec<any, any>, Map<number, [unknown, number]>>>()
  const cacheFor = (buf: Uint8Array, c: L.Codec<any, any>): Map<number, [unknown, number]> => {
    let m = cache.get(buf)
    if (!m) cache.set(buf, (m = new Map()))
    let cm = m.get(c)
    if (!cm) m.set(c, (cm = new Map()))
    return cm
  }

  /** Decode at `start` → `[value, end]`; unsized decodes are cached per `[buffer, codec, start]`. */
  const read = (c: L.Codec<any, any>, buf: Uint8Array, start: number): [unknown, number] => {
    if (L.is.sized(c)) return decode(c, buf, start) as [unknown, number]
    const cm = cacheFor(buf, c)
    let entry = cm.get(start)
    if (!entry) cm.set(start, (entry = decode(c, buf, start) as [unknown, number]))
    return entry
  }

  /** Write `value` at `start`; unsized rewrites must match the existing encoded byte length. */
  const write = (c: L.Codec<any, any>, buf: Uint8Array, start: number, value: unknown): void => {
    if (L.is.sized(c)) {
      encode(c, value, buf, start)
      cache.get(buf)?.clear() // sized write may invalidate composite reads spanning this offset
      return
    }
    const [, oldEnd] = read(c, buf, start)
    const oldLen = oldEnd - start
    const scratch = encode(c, value)
    if (scratch.length !== oldLen) {
      throw new RangeError(
        `lens: cannot resize ${describeCodec(c)} in place (was ${oldLen} bytes, would be ${scratch.length})`,
      )
    }
    buf.set(scratch, start)
    cache.get(buf)?.clear()
  }

  const slice = (c: L.Codec<any, any>, buf: Uint8Array, start: number): Uint8Array => {
    if (L.is.sized(c)) return buf.subarray(start, start + c.s)
    const [, end] = read(c, buf, start)
    return buf.subarray(start, end)
  }

  /** Absolute start position of a field. */
  const startOf = (o: OffsetOf, buf: Uint8Array, base: number): number =>
    o.type === 'resolved' ? base + o.offset : o.fn(buf, base) + o.add

  /** Offset of the field after the one at `o`; sized successors collapse to arithmetic. */
  const advance = (o: OffsetOf, c: L.Codec<any, any>): OffsetOf => {
    if (L.is.sized(c)) return advanceBy(o, c.s)
    const prev = o
    const fn = (buf: Uint8Array, base: number) => read(c, buf, startOf(prev, buf, base))[1]
    return { type: 'unresolved', fn, add: 0 }
  }

  /** Walk an unsized item stream once and return an O(1) index→offset lookup. */
  const makeUnsizedItemStart = (
    buf: Uint8Array,
    item: L.Codec<any, any>,
    length: number,
    dataStart: number,
  ): ((i: number) => number) => {
    const offsets: number[] = new Array(length + 1)
    offsets[0] = dataStart
    for (let i = 0; i < length; i++) offsets[i + 1] = read(item, buf, offsets[i]!)[1]
    return (i) => offsets[i]!
  }

  const buildIterator = (buf: Uint8Array, item: L.Codec<any, any>, length: number, dataStart: number) =>
    function* () {
      if (L.is.sized(item)) {
        for (let i = 0; i < length; i++) yield read(item, buf, dataStart + i * item.s)[0]
      } else {
        let pos = dataStart
        for (let i = 0; i < length; i++) {
          const [v, next] = read(item, buf, pos)
          yield v
          pos = next
        }
      }
    }

  const buildForEach =
    (buf: Uint8Array, item: L.Codec<any, any>, length: number, dataStart: number) =>
    (fn: (v: unknown, i: number) => void) => {
      if (L.is.sized(item)) {
        for (let i = 0; i < length; i++) fn(read(item, buf, dataStart + i * item.s)[0], i)
      } else {
        let pos = dataStart
        for (let i = 0; i < length; i++) {
          const [v, next] = read(item, buf, pos)
          fn(v, i)
          pos = next
        }
      }
    }

  const buildToArray =
    (buf: Uint8Array, item: L.Codec<any, any>, length: number, dataStart: number) => (): unknown[] => {
      const out = new Array(length)
      if (L.is.sized(item)) {
        for (let i = 0; i < length; i++) out[i] = read(item, buf, dataStart + i * item.s)[0]
      } else {
        let pos = dataStart
        for (let i = 0; i < length; i++) {
          const [v, next] = read(item, buf, pos)
          out[i] = v
          pos = next
        }
      }
      return out
    }

  const buildNode = (c: L.Codec<any, any>, o: OffsetOf): any => {
    const node: any = {
      $codec: c,
      $read: (buf: Uint8Array, base = 0) => read(c, buf, startOf(o, buf, base))[0],
      $write: (buf: Uint8Array, v: unknown, base = 0) => write(c, buf, startOf(o, buf, base), v),
      $slice: (buf: Uint8Array, base = 0) => slice(c, buf, startOf(o, buf, base)),
    }
    if (o.type === 'resolved') node.$offset = o.offset
    if (L.is.sized(c)) node.$size = c.s
    return node
  }

  const buildStruct = (node: any, o: OffsetOf, entries: Iterable<[string | number, L.Codec<any, any>]>) => {
    let off = o
    for (const [k, c] of entries) {
      node[k] = build(c, off)
      off = advance(off, c)
    }
  }

  const buildList = (node: any, o: OffsetOf, item: L.Codec<any, any>, len: L.Codec<number>) => {
    node.bind = (buf: Uint8Array, base = 0) => {
      const start = startOf(o, buf, base)
      const [length, dataStart] = read(len, buf, start) as [number, number]
      const itemStart = L.is.sized(item)
        ? (i: number) => dataStart + i * item.s
        : makeUnsizedItemStart(buf, item, length, dataStart)
      const check = (i: number) => {
        if (i < 0 || i >= length) throw new RangeError(`lens: list index ${i} out of bounds [0, ${length})`)
      }
      const at = (i: number) => (check(i), read(item, buf, itemStart(i))[0])
      return {
        length,
        ...(L.is.sized(item) && { size: item.s }),
        at,
        set: (i: number, v: unknown) => (check(i), write(item, buf, itemStart(i), v)),
        forEach: buildForEach(buf, item, length, dataStart),
        toArray: buildToArray(buf, item, length, dataStart),
        *[Symbol.iterator]() {
          for (let i = 0; i < length; i++) yield at(i)
        },
      }
    }
  }

  const buildUnion = (node: any, o: OffsetOf, variants: L.RecordSized, slot: number) => {
    const keys = Object.keys(variants)
    const payload = advanceBy(o, 1)
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]!,
        v = variants[k]!,
        idx = i
      const leaf: any = {
        $codec: v,
        $size: v.s,
        $read: (buf: Uint8Array, base = 0) => {
          const start = startOf(o, buf, base)
          return buf[start] === idx ? read(v, buf, start + 1)[0] : undefined
        },
        $write: (buf: Uint8Array, value: unknown, base = 0) => {
          if (value === undefined) return
          const start = startOf(o, buf, base)
          buf[start] = idx
          write(v, buf, start + 1, value)
          const end = start + 1 + v.s,
            slotEnd = start + slot
          if (end < slotEnd) buf.fill(0, end, slotEnd)
        },
        $slice: (buf: Uint8Array, base = 0) => {
          const start = startOf(o, buf, base)
          return buf.subarray(start + 1, start + 1 + v.s)
        },
      }
      if (payload.type === 'resolved') leaf.$offset = payload.offset
      leaf.bind = (buf: Uint8Array, base = 0) => bindNode(leaf, buf, base)
      node[k] = leaf
    }
    node.$match = (cb: any) => ({
      $read: (buf: Uint8Array, base = 0) => {
        const tag = buf[startOf(o, buf, base)]!
        const k = keys[tag]
        if (k === undefined) throw new RangeError(`lens: union tag ${tag} out of bounds [0, ${keys.length})`)
        cb[k](build(variants[k]!, payload))
      },
    })
  }

  const buildTaggedUnion = (node: any, o: OffsetOf, shape: L.UnionTaggedShape['shape'] & any) => {
    const { variants, tag } = shape as { variants: L.Codec<any>[]; tag: L.Codec<any> }
    // Find variant 0's literal/constant tag field by iterating its struct shape — same
    // discovery pattern as debug.ts, avoids carrying `key` in the codec's shape descriptor.
    const tagFieldOf = (v: any) => Object.values(v.shape).find((f: any) => L.is.literal(f) || L.is.constant(f)) as any
    const writesIndex = tagFieldOf(variants[0]).s === 0
    const payload = writesIndex ? advanceBy(o, L._sz(tag)) : o
    const tagValues = variants.map((v) => tagFieldOf(v).value)
    // Pre-build per-variant lenses at the payload offset; each is a Lens<variant>.
    const variantLens = variants.map((v) => build(v, payload))
    node.$match = (cb: any) => ({
      $read: (buf: Uint8Array, base = 0) => {
        const start = startOf(o, buf, base)
        const [val] = decode(tag, buf, start) as [unknown, number]
        const idx = writesIndex ? (val as number) : tagValues.indexOf(val)
        if (idx < 0 || idx >= variants.length) {
          throw new RangeError(`lens: union tag ${JSON.stringify(val)} not found`)
        }
        // Tagged callbacks receive a BoundLens — bind to the buffer so handlers
        // can drill without threading buf around.
        cb[tagValues[idx] as any](bindNode(variantLens[idx], buf, base))
      },
    })
  }

  const buildSet = (node: any, o: OffsetOf, item: L.Codec<any, any>) => {
    node.bind = (buf: Uint8Array, base = 0) => {
      const start = startOf(o, buf, base)
      const end = buf.byteLength
      let length: number
      if (L.is.sized(item)) length = ((end - start) / item.s) | 0
      else {
        length = 0
        for (let pos = start; pos < end; length++) pos = read(item, buf, pos)[1]
      }
      return {
        length,
        ...(L.is.sized(item) && { size: item.s }),
        forEach: buildForEach(buf, item, length, start),
        toArray: buildToArray(buf, item, length, start),
        [Symbol.iterator]: buildIterator(buf, item, length, start),
      }
    }
  }

  /** Dispatch on the codec's structural kind to attach composite accessors. */
  const build = (c: L.Codec<any, any>, o: OffsetOf): any => {
    const node: any = buildNode(c, o)
    if (isLenseShape(c)) {
      if (c.label === 'lazy') return build(c.shape.inner, o)
      switch (c.label) {
        case 'struct':
          buildStruct(node, o, Object.entries(c.shape))
          break
        case 'tuple': {
          const entries = c.shape.map((cc, i) => [i, cc] as [number, L.Codec<any, any>])
          buildStruct(node, o, entries)
          node.length = c.shape.length
          break
        }
        case 'array': {
          const { item, size } = c.shape
          const itemSize = L.is.sized(item) ? item.s : 0
          const itemCache: any[] = new Array(size)
          node.length = size
          node.at = (i: number) => {
            if (i < 0 || i >= size) throw new RangeError(`lens: array index ${i} out of bounds [0, ${size})`)
            return itemCache[i] ?? (itemCache[i] = build(item, advanceBy(o, i * itemSize)))
          }
          break
        }
        case 'list':
          buildList(node, o, c.shape.item, c.shape.len)
          break
        case 'set':
          buildSet(node, o, c.shape.item)
          break
        case 'union-keyed':
          if (!L.is.sized(c)) throw new Error('lens: union-keyed codec must be sized')
          buildUnion(node, o, c.shape.variants as L.RecordSized, (c as any).s as number)
          break
        case 'union-tagged':
          if (!L.is.sized(c)) throw new Error('lens: union-tagged codec must be sized')
          buildTaggedUnion(node, o, c.shape as any)
          break
      }
    }
    // Attach `bind` last; for list/set, wrap the existing iteration-helper bind
    // so the bound result is a superset (BoundList/BoundSet + bound base accessors).
    const seqBind: ((buf: Uint8Array, base?: number) => any) | undefined = node.bind
    node.bind = (buf: Uint8Array, base = 0) => bindNode(node, buf, base, seqBind)
    return node
  }

  return build(codec as any, { type: 'resolved', offset: 0 }) as Lens<X>
}

/** Build a parallel lens tree whose `$`-accessors close over `(buf, base)`. */
const bindNode = (node: any, buf: Uint8Array, base: number, seqBind?: (buf: Uint8Array, base?: number) => any): any => {
  // For list/set, the seq-specific bind already produces the full iteration surface.
  // Build the base accessors directly onto it; skip the struct/tuple key walk.
  const bound: any = seqBind ? seqBind(buf, base) : {}
  bound.$codec = node.$codec
  bound.$read = () => node.$read(buf, base)
  bound.$write = (v: unknown) => node.$write(buf, v, base)
  bound.$slice = () => node.$slice(buf, base)
  if (node.$offset !== undefined) bound.$offset = node.$offset + base
  if (node.$size !== undefined) bound.$size = node.$size
  if (seqBind) return bound
  for (const k of Object.keys(node)) {
    if (k[0] === '$' || k === 'bind' || k === 'length' || k === 'at') continue
    bound[k] = node[k].bind(buf, base)
  }
  if (typeof node.length === 'number') bound.length = node.length
  if (typeof node.at === 'function') {
    bound.at = (i: number) => node.at(i).bind(buf, base)
  }
  if (typeof node.$match === 'function') {
    // Tagged callbacks already receive a BoundLens; keyed callbacks receive an
    // unbound Lens and must be wrapped so the bound API exposes BoundLens too.
    bound.$match =
      node.$codec.label === 'union-tagged'
        ? (cb: any) => node.$match(cb).$read(buf, base)
        : (cb: any) =>
            node
              .$match(Object.fromEntries(Object.keys(cb).map((k) => [k, (v: any) => cb[k](v.bind(buf, base))])))
              .$read(buf, base)
  }
  return bound
}

type OffsetOf =
  | { type: 'resolved'; offset: number }
  | { type: 'unresolved'; fn: (buf: Uint8Array, base: number) => number; add: number }

/** Add a constant byte amount to an offset without re-walking dynamic predecessors. */
const advanceBy = (o: OffsetOf, n: number): OffsetOf =>
  o.type === 'resolved' ? { type: 'resolved', offset: o.offset + n } : { type: 'unresolved', fn: o.fn, add: o.add + n }

const describeCodec = (c: L.Codec<any, any>): string => (isLenseShape(c) ? `${c.label} codec` : 'codec')

// ---------------- Types ----------------
/** Lens over a codec; composites expose extra field/index accessors via `Extra<X>`. */
export type Lens<X> = LensBase<X> & Extra<X>

export type LensBase<X> = {
  /** Static byte offset relative to `base`; absent when a dynamic predecessor makes it unresolvable. */
  readonly $offset?: number
  /** Static byte size; absent for unsized codecs. */
  readonly $size?: number
  /** Underlying codec. */
  readonly $codec: X
  /** Decode the value at this offset. */
  $read(buf: Uint8Array, base?: number): L.Decoded<X>
  /** Write at this offset in place; throws if an unsized rewrite would change byte length. */
  $write(buf: Uint8Array, value: L.Encodable<X>, base?: number): void
  /** Zero-copy `Uint8Array` view covering this lens's bytes within `buf`. */
  $slice(buf: Uint8Array, base?: number): Uint8Array
  /** Bind `buf` (+ optional `base`) once; returns a parallel tree whose `$`-accessors take no buffer. */
  bind(buf: Uint8Array, base?: number): BoundLens<X>
}

export type LenseShapes =
  | L.StructShape
  | L.ListShape
  | L.ArrayShape
  | L.TupleShape
  | L.TupleSized
  | L.MapShape
  | L.SetShape
  | L.LazyShape
  | L.UnionKeyedShape<L.RecordSized>
  | L.UnionTaggedShape<any, any[]>
  | L.PaddedShape
  | L.FramedShape

// Composite-shape type augmentations. Discriminated by `label` so TS does one
// `infer K` + one indexed access instead of walking N sequential `extends`.
// Slots missing the structural match (e.g. unsized `union-tagged`) fall back to LeafX.
type ExtraMap<X> = {
  struct: X extends L.StructShape<infer S> ? StructLens<S> : LeafX<X>
  tuple: X extends L.TupleShape<infer T> ? TupleLens<T> : LeafX<X>
  array: X extends L.ArrayShape<infer L, infer I> ? ArrayLens<L, I> : LeafX<X>
  'union-keyed': X extends L.UnionKeyedShape<infer V> ? UnionKeyedLens<V> : LeafX<X>
  'union-tagged': X extends L.UnionTaggedSizedCodec<infer K, infer V> ? UnionTaggedLens<K, V> : LeafX<X>
  list: {}
  set: {}
  lazy: X extends L.LazyShape<infer C> ? Extra<C> : LeafX<X>
}
type Extra<X> = X extends { label: infer K extends keyof ExtraMap<X> } ? ExtraMap<X>[K] : LeafX<X>
type LeafX<X> =
  X extends L.Codec<infer Inner>
    ? Inner extends Record<string, any>
      ? { [K in keyof Inner]: LensBase<L.Codec<Inner[K], Inner[K]>> }
      : {}
    : {}

type StructLens<S> = { readonly [K in keyof S]: Lens<S[K]> }
type TupleLens<T> = { [K in keyof T]: Lens<T[K]> } & { readonly length: number }
type ArrayLens<L, I> = { readonly length: L; at(i: number): Lens<I> }
type UnionKeyedLens<V> = {
  readonly [K in keyof V]: LensBase<L.Codec<L.Decoded<V[K]> | undefined, L.Encodable<V[K]> | undefined>>
} & {
  $match(cb: { [K in keyof V]: (v: Lens<V[K]>) => void }): { $read: (buf: Uint8Array, base?: number) => void }
}

type UnionTaggedLens<K, V> = {
  $match(cb: TaggedCb<K, V>): { $read: (buf: Uint8Array, base?: number) => void }
}

// A callback object keyed by every variant's tag value, each receiving the
// corresponding `BoundLens<Variant>`. Single mapped type over the tag union
// (no UnionToIntersection — costly distribute+collapse); variant is resolved
// via `Extract` against the variant struct's `shape[K].value`.
type TaggedCb<K, V> = V extends readonly unknown[]
  ? {
      [T in TagOf<V[number], K>]: (
        v: BoundLens<Extract<V[number], { shape: { [_ in K & string]: { value: T } } }>>,
      ) => void
    }
  : never
type TagOf<C, K> = Extract<K extends keyof L.Decoded<C> ? L.Decoded<C>[K] : never, string | number>

/** Bound lens — `.bind(buf)` returns a parallel tree whose `$`-accessors close over the buffer. */
export type BoundLens<X> = BoundLensBase<X> & BoundExtra<X>

export type BoundLensBase<X> = {
  /** Absolute byte offset within `buf` (already includes `base`); absent for dynamic positions. */
  readonly $offset?: number
  readonly $size?: number
  readonly $codec: X
  /** Decode the value. */
  $read(): L.Decoded<X>
  /** Write in place; throws if an unsized rewrite would change byte length. */
  $write(value: L.Encodable<X>): void
  /** Zero-copy `Uint8Array` view covering this lens's bytes. */
  $slice(): Uint8Array
}

// Same label-indexed dispatch as `Extra<X>`; see the comment there.
type BoundExtraMap<X> = {
  struct: X extends L.StructShape<infer S> ? { readonly [K in keyof S]: BoundLens<S[K]> } : BoundLeafX<X>
  tuple: X extends L.TupleShape<infer T>
    ? { [K in keyof T]: BoundLens<T[K]> } & { readonly length: number }
    : BoundLeafX<X>
  array: X extends L.ArrayShape<infer L, infer I> ? { readonly length: L; at(i: number): BoundLens<I> } : BoundLeafX<X>
  'union-keyed': X extends L.UnionKeyedShape<infer V> ? BoundUnionKeyedLens<V> : BoundLeafX<X>
  'union-tagged': X extends L.UnionTaggedSizedCodec<infer K, infer V> ? BoundUnionTaggedLens<K, V> : BoundLeafX<X>
  list: X extends L.ListShape<infer I> ? BoundList<I> : BoundLeafX<X>
  set: X extends L.SetShape<infer I> ? BoundSet<I> : BoundLeafX<X>
  lazy: X extends L.LazyShape<infer C> ? BoundExtra<C> : BoundLeafX<X>
}
type BoundExtra<X> = X extends { label: infer K extends keyof BoundExtraMap<X> } ? BoundExtraMap<X>[K] : BoundLeafX<X>
type BoundLeafX<X> =
  X extends L.Codec<infer Inner>
    ? Inner extends readonly (infer I)[]
      ? BoundList<L.Codec<I, I>>
      : Inner extends Record<string, any>
        ? { readonly [K in keyof Inner]: BoundLensBase<L.Codec<Inner[K], Inner[K]>> }
        : {}
    : {}

export type BoundUnionKeyedLens<V> = {
  readonly [K in keyof V]: BoundLens<L.Codec<L.Decoded<V[K]> | undefined, L.Encodable<V[K]> | undefined>>
} & {
  $match(cb: { [K in keyof V]: (v: BoundLens<V[K]>) => void }): void
}

export type BoundUnionTaggedLens<K, V> = {
  $match(cb: TaggedCb<K, V>): void
}

/** Reusable handle for random access into a list, returned by `lens(...).bind(buf)`. */
export interface BoundList<I> {
  readonly length: number
  /** Static item size; absent for unsized items. */
  readonly size?: number
  at(i: number): L.Decoded<I>
  set(i: number, value: L.Encodable<I>): void
  forEach(fn: (v: L.Decoded<I>, i: number) => void): void
  toArray(): L.Decoded<I>[]
  [Symbol.iterator](): IterableIterator<L.Decoded<I>>
}

/** Reusable handle for iterating a set; sets are unordered so there is no `at`/`set`. */
export interface BoundSet<I> {
  readonly length: number
  /** Static item size; absent for unsized items. */
  readonly size?: number
  forEach(fn: (v: L.Decoded<I>, i: number) => void): void
  toArray(): L.Decoded<I>[]
  [Symbol.iterator](): IterableIterator<L.Decoded<I>>
}

const LenseShapes = new Set<LenseShapes['label']>([
  'struct',
  'tuple',
  'array',
  'list',
  'set',
  'lazy',
  'union-keyed',
  'union-tagged',
  'padded',
  'framed',
])
const isLenseShape = (shape: any): shape is LenseShapes => LenseShapes.has(shape.label)
