import { decode, encode, reader } from './io.js'
import * as L from './lib/index.js'

/** Build a lens tree mirroring `codec`'s shape for random-access read/write at fixed offsets. */
export const lens: {
  <X extends lens.Lensable>(codec: X): lens.Lens<X>
  <X extends L.Codec.Type<any, any> & { shape?: undefined }>(codec: X): lens.Lens<X>
} = <X extends lens.Lensable>(codec: X): lens.Lens<X> => {
  // Two-level cache: per-buffer, per-codec, keyed by start offset.
  // Codec-level keying matters because list bind reads the length codec at the
  // same offset the list codec itself starts — without it the entries collide.
  const cache = new WeakMap<Uint8Array, Map<L.Codec.Type<any, any>, Map<number, [unknown, number]>>>()
  const cacheFor = (buf: Uint8Array, c: L.Codec.Type<any, any>): Map<number, [unknown, number]> => {
    let m = cache.get(buf)
    if (!m) cache.set(buf, (m = new Map()))
    let cm = m.get(c)
    if (!cm) m.set(c, (cm = new Map()))
    return cm
  }

  /** Decode at `start` → `[value, end]`; unsized decodes are cached per `[buffer, codec, start]`. */
  const read = (c: L.Codec.Type<any, any>, buf: Uint8Array, start: number): [unknown, number] => {
    if (L.is.sized(c)) {
      const r = reader(buf, { offset: start })
      return [decode(c, r), r.pos]
    }
    const cm = cacheFor(buf, c)
    let entry = cm.get(start)
    if (!entry) {
      const r = reader(buf, { offset: start })
      cm.set(start, (entry = [decode(c, r), r.pos]))
    }
    return entry
  }

  /** Invalidate cached entries for `buf` whose `[start, end)` overlaps the dirty region. */
  const invalidate = (buf: Uint8Array, dStart: number, dEnd: number): void => {
    const m = cache.get(buf)
    if (!m) return
    for (const cm of m.values()) {
      for (const [s, entry] of cm) {
        if (s < dEnd && entry[1] > dStart) cm.delete(s)
      }
    }
  }

  /** Write `value` at `start`; unsized rewrites must match the existing encoded byte length. */
  const write = (c: L.Codec.Type<any, any>, buf: Uint8Array, start: number, value: unknown): void => {
    if (L.is.sized(c)) {
      encode(c, value, buf, start)
      invalidate(buf, start, start + c.s)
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
    invalidate(buf, start, oldEnd)
  }

  const slice = (c: L.Codec.Type<any, any>, buf: Uint8Array, start: number): Uint8Array => {
    if (L.is.sized(c)) return buf.subarray(start, start + c.s)
    const [, end] = read(c, buf, start)
    return buf.subarray(start, end)
  }

  /** Absolute start position of a field. */
  const startOf = (o: OffsetOf, buf: Uint8Array, base: number): number =>
    o.type === 'resolved' ? base + o.offset : o.fn(buf, base) + o.add

  /** Offset of the field after the one at `o`; sized successors collapse to arithmetic. */
  const advance = (o: OffsetOf, c: L.Codec.Type<any, any>): OffsetOf => {
    if (L.is.sized(c)) return advanceBy(o, c.s)
    const prev = o
    const fn = (buf: Uint8Array, base: number) => read(c, buf, startOf(prev, buf, base))[1]
    return { type: 'unresolved', fn, add: 0 }
  }

  /** Walk an unsized item stream once and return an O(1) index→offset lookup. */
  const makeUnsizedItemStart = (
    buf: Uint8Array,
    item: L.Codec.Type<any, any>,
    length: number,
    dataStart: number,
  ): ((i: number) => number) => {
    const offsets: number[] = new Array(length + 1)
    offsets[0] = dataStart
    for (let i = 0; i < length; i++) offsets[i + 1] = read(item, buf, offsets[i]!)[1]
    return (i) => offsets[i]!
  }

  const buildForEach =
    (buf: Uint8Array, item: L.Codec.Type<any, any>, length: number, dataStart: number) =>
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
    (buf: Uint8Array, item: L.Codec.Type<any, any>, length: number, dataStart: number) => (): unknown[] => {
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

  const buildNode = (c: L.Codec.Type<any, any>, o: OffsetOf): any => {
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

  const buildStruct = (node: any, o: OffsetOf, entries: Iterable<[string | number, L.Codec.Type<any, any>]>) => {
    let off = o
    for (const [k, c] of entries) {
      node[k] = build(c, off)
      off = advance(off, c)
    }
  }

  const buildList = (node: any, o: OffsetOf, item: L.Codec.Type<any, any>, len: L.Codec.Type<number>) => {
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
    // Pre-built drillable lenses, one per variant — handed to `$match` callbacks.
    const variantLens = keys.map((k) => build(variants[k]!, payload))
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
          encode(v, value, buf, start + 1)
          const end = start + 1 + v.s,
            slotEnd = start + slot
          if (end < slotEnd) buf.fill(0, end, slotEnd)
          invalidate(buf, start, slotEnd)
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
    node.$match =
      (cb: any) =>
      (buf: Uint8Array, base = 0) => {
        const tag = buf[startOf(o, buf, base)]!
        const k = keys[tag]
        if (k === undefined) throw new RangeError(`lens: union tag ${tag} out of bounds [0, ${keys.length})`)
        cb[k](variantLens[tag]!)
      }
  }

  const buildTaggedUnion = (node: any, o: OffsetOf, shape: L.tagged.Shape['shape'] & any) => {
    const { variants, tag } = shape as { variants: L.Codec.Type<any>[]; tag: L.Codec.Type<any> }
    // Find variant 0's literal/constant tag field by iterating its struct shape — same
    // discovery pattern as debug.ts, avoids carrying `key` in the codec's shape descriptor.
    const tagFieldOf = (v: any) => Object.values(v.shape).find((f: any) => L.is.literal(f) || L.is.constant(f)) as any
    const writesIndex = tagFieldOf(variants[0]).s === 0
    const payload = writesIndex ? advanceBy(o, L._sz(tag)) : o
    const tagValues = variants.map((v) => tagFieldOf(v).value)
    // Pre-build per-variant lenses at the payload offset; each is a Lens<variant>.
    const variantLens = variants.map((v) => build(v, payload))
    node.$match =
      (cb: any) =>
      (buf: Uint8Array, base = 0) => {
        const start = startOf(o, buf, base)
        const [val] = read(tag, buf, start)
        const idx = writesIndex ? (val as number) : tagValues.indexOf(val)
        if (idx < 0 || idx >= variants.length) {
          throw new RangeError(`lens: union tag ${JSON.stringify(val)} not found`)
        }
        // Tagged callbacks receive a BoundLens — bind to the buffer so handlers
        // can drill without threading buf around.
        cb[tagValues[idx] as any](bindNode(variantLens[idx], buf, base))
      }
  }

  /** Dispatch on the codec's structural kind to attach composite accessors. */
  const build = (c: L.Codec.Type<any, any>, o: OffsetOf): any => {
    const node: any = buildNode(c, o)
    if (isLenseShape(c)) {
      if (c.label === 'lazy') return build(c.shape.inner, o)
      switch (c.label) {
        case 'struct':
          buildStruct(node, o, Object.entries(c.shape))
          break
        case 'tuple': {
          const entries = c.shape.map((cc, i) => [i, cc] as [number, L.Codec.Type<any, any>])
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
        case 'keyed':
          if (!L.is.sized(c)) throw new Error('lens: keyed codec must be sized')
          buildUnion(node, o, c.shape.variants as L.RecordSized, (c as any).s as number)
          break
        case 'tagged':
          if (!L.is.sized(c)) throw new Error('lens: tagged codec must be sized')
          buildTaggedUnion(node, o, c.shape as any)
          break
        case 'typed.struct': {
          const { constructor: Ctor, le, keys } = c.shape as L.typed.struct.Shape['shape']
          const bpe = Ctor.BYTES_PER_ELEMENT
          const needsSwap = HOST_LE !== le && bpe > 1
          // Bind: allocate the TypedArray once, expose each key as a getter/setter that
          // indexes directly into it. Setters copy the affected element back to `buf`.
          node.bind = (buf: Uint8Array, base = 0) => {
            const start = startOf(o, buf, base)
            const arr = tyView(Ctor, le, bpe, buf, start, keys.length)
            const u8 = new Uint8Array(arr.buffer)
            const bound: any = {}
            for (let i = 0; i < keys.length; i++) {
              const idx = i
              const slot = u8.subarray(idx * bpe, (idx + 1) * bpe)
              const off = start + idx * bpe
              Object.defineProperty(bound, keys[idx]!, {
                enumerable: true,
                get: () => arr[idx],
                set: (v) => {
                  arr[idx] = v
                  if (needsSwap) {
                    const tmp = new Uint8Array(slot)
                    swap(tmp, bpe)
                    buf.set(tmp, off)
                  } else buf.set(slot, off)
                  invalidate(buf, off, off + bpe)
                },
              })
            }
            return bound
          }
          break
        }
        case 'typed.array': {
          if (L.is.sized(c)) {
            const { constructor: Ctor } = c.shape as L.typed.array.Shape['shape']
            node.length = c.s / Ctor.BYTES_PER_ELEMENT
          }
          break
        }
      }
    }
    // Attach `bind` last; for list, wrap the existing iteration-helper bind
    // so the bound result is a superset (BoundList + bound base accessors).
    const seqBind: ((buf: Uint8Array, base?: number) => any) | undefined = node.bind
    node.bind = (buf: Uint8Array, base = 0) => bindNode(node, buf, base, seqBind)
    return node
  }

  return build(codec as any, { type: 'resolved', offset: 0 }) as lens.Lens<X>
}

/** Build a parallel lens tree whose `$`-accessors close over `(buf, base)`. */
const bindNode = (node: any, buf: Uint8Array, base: number, seqBind?: (buf: Uint8Array, base?: number) => any): any => {
  // For list, the seq-specific bind already produces the full iteration surface.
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
      node.$codec.label === 'tagged'
        ? (cb: any) => node.$match(cb)(buf, base)
        : (cb: any) =>
            node.$match(Object.fromEntries(Object.keys(cb).map((k) => [k, (v: any) => cb[k](v.bind(buf, base))])))(
              buf,
              base,
            )
  }
  return bound
}

type OffsetOf =
  | { type: 'resolved'; offset: number }
  | { type: 'unresolved'; fn: (buf: Uint8Array, base: number) => number; add: number }

/** Add a constant byte amount to an offset without re-walking dynamic predecessors. */
const advanceBy = (o: OffsetOf, n: number): OffsetOf =>
  o.type === 'resolved' ? { type: 'resolved', offset: o.offset + n } : { type: 'unresolved', fn: o.fn, add: o.add + n }

const describeCodec = (c: L.Codec.Type<any, any>): string => (isLenseShape(c) ? `${c.label} codec` : 'codec')

export declare namespace lens {
  /** Lens over a codec; composites expose extra field/index accessors via `Extra<X>`. */
  export type Lens<X> = Base<X> & Extra<X>

  type Base<X> = {
    /** Static byte offset relative to `base`; absent when a dynamic predecessor makes it unresolvable. */
    readonly $offset?: number
    /** Static byte size; absent for unsized codecs. */
    readonly $size?: number
    /** Underlying codec. */
    readonly $codec: X
    /** Decode the value at this offset. */
    $read(buf: Uint8Array, base?: number): L.Codec.Decoded<X>
    /** Write at this offset in place; throws if an unsized rewrite would change byte length. */
    $write(buf: Uint8Array, value: L.Codec.Encodable<X>, base?: number): void
    /** Zero-copy `Uint8Array` view covering this lens's bytes within `buf`. */
    $slice(buf: Uint8Array, base?: number): Uint8Array
    /** Bind `buf` (+ optional `base`) once; returns a parallel tree whose `$`-accessors take no buffer. */
    bind(buf: Uint8Array, base?: number): Bound<X>
  }

  /** Composite codecs that can be lens'd. */
  export type Lensable =
    | L.struct.Shape
    | L.list.Shape
    | L.array.Shape
    | L.tuple.Shape
    | L.lazy.Shape
    | L.keyed.Shape<L.RecordSized>
    | L.tagged.Shape<any, any[]>
    | L.padded.Shape
    | L.framed.Shape
    | (L.typed.array.Shape & L.Codec.Size)
    | (L.typed.struct.Shape & L.Codec.Size)

  // Composite-shape type augmentations. Discriminated by `label` so TS does one `infer K` + one indexed access
  type ExtraMap<X> = {
    struct: X extends L.struct.Shape<infer S> ? StructLens<S> : LeafX<X>
    tuple: X extends L.tuple.Shape<infer T> ? TupleLens<T> : LeafX<X>
    array: X extends L.array.Shape<infer L, infer I> ? ArrayLens<L, I> : LeafX<X>
    keyed: X extends L.keyed.Shape<infer V> ? UnionKeyed<V> : LeafX<X>
    tagged: X extends L.tagged.Sized<infer K, infer V> ? UnionTagged<K, V> : LeafX<X>
    list: {}
    lazy: X extends L.lazy.Shape<infer C> ? Extra<C> : LeafX<X>
    'typed.array': X extends L.Codec.Size ? { readonly length: number } : {}
    'typed.struct': {}
  }
  type Extra<X> = X extends { label: infer K extends keyof ExtraMap<X> } ? ExtraMap<X>[K] : LeafX<X>
  type LeafX<X> =
    X extends L.Codec.Type<infer Inner>
      ? Inner extends Record<string, any>
        ? { [K in keyof Inner]: Base<L.Codec.Type<Inner[K], Inner[K]>> }
        : {}
      : {}

  type StructLens<S> = { readonly [K in keyof S]: Lens<S[K]> }
  type TupleLens<T> = { [K in keyof T]: Lens<T[K]> } & { readonly length: number }
  type ArrayLens<L, I> = { readonly length: L; at(i: number): Lens<I> }
  type UnionKeyed<V> = {
    readonly [K in keyof V]: Base<L.Codec.Type<L.Codec.Decoded<V[K]> | undefined, L.Codec.Encodable<V[K]> | undefined>>
  } & {
    $match(cb: { [K in keyof V]: (v: Lens<V[K]>) => void }): (buf: Uint8Array, base?: number) => void
  }

  type UnionTagged<K, V> = {
    $match(cb: TaggedCb<K, V>): (buf: Uint8Array, base?: number) => void
  }

  /** Bound lens — `.bind(buf)` returns a parallel tree whose `$`-accessors close over the buffer. */
  export type Bound<X> = BoundBase<X> & BoundExtra<X>

  type BoundBase<X> = {
    /** Absolute byte offset within `buf` (already includes `base`); absent for dynamic positions. */
    readonly $offset?: number
    readonly $size?: number
    readonly $codec: X
    /** Decode the value. */
    $read(): L.Codec.Decoded<X>
    /** Write in place; throws if an unsized rewrite would change byte length. */
    $write(value: L.Codec.Encodable<X>): void
    /** Zero-copy `Uint8Array` view covering this lens's bytes. */
    $slice(): Uint8Array
  }

  // Same label-indexed dispatch as `Extra<X>`;
  type BoundExtraMap<X> = {
    struct: X extends L.struct.Shape<infer S> ? { readonly [K in keyof S]: Bound<S[K]> } : BoundLeafX<X>
    tuple: X extends L.tuple.Shape<infer T>
      ? { [K in keyof T]: Bound<T[K]> } & { readonly length: number }
      : BoundLeafX<X>
    array: X extends L.array.Shape<infer L, infer I> ? { readonly length: L; at(i: number): Bound<I> } : BoundLeafX<X>
    keyed: X extends L.keyed.Shape<infer V> ? BoundUnionKeyed<V> : BoundLeafX<X>
    tagged: X extends L.tagged.Sized<infer K, infer V> ? BoundUnionTagged<K, V> : BoundLeafX<X>
    list: X extends L.list.Shape<infer I> ? BoundList<I> : BoundLeafX<X>
    lazy: X extends L.lazy.Shape<infer C> ? BoundExtra<C> : BoundLeafX<X>
    'typed.array': X extends L.Codec.Size ? { readonly length: number } : BoundLeafX<X>
    'typed.struct': X extends L.typed.struct.Shape<infer Key> ? { [K in Key[number]]: number } : BoundLeafX<X>
  }

  type BoundExtra<X> = X extends { label: infer K extends keyof BoundExtraMap<X> } ? BoundExtraMap<X>[K] : BoundLeafX<X>
  type BoundLeafX<X> =
    X extends L.Codec.Type<infer Inner>
      ? Inner extends readonly (infer I)[]
        ? BoundList<L.Codec.Type<I, I>>
        : Inner extends Record<string, any>
          ? { readonly [K in keyof Inner]: BoundBase<L.Codec.Type<Inner[K], Inner[K]>> }
          : {}
      : {}

  export type BoundUnionKeyed<V> = {
    readonly [K in keyof V]: Bound<L.Codec.Type<L.Codec.Decoded<V[K]> | undefined, L.Codec.Encodable<V[K]> | undefined>>
  } & {
    $match(cb: { [K in keyof V]: (v: Bound<V[K]>) => void }): void
  }

  export type BoundUnionTagged<K, V> = {
    $match(cb: TaggedCb<K, V>): void
  }

  /** Reusable handle for random access into a list, returned by `lens(...).bind(buf)`. */
  export interface BoundList<I> {
    readonly length: number
    /** Static item size; absent for unsized items. */
    readonly size?: number
    at(i: number): L.Codec.Decoded<I>
    set(i: number, value: L.Codec.Encodable<I>): void
    forEach(fn: (v: L.Codec.Decoded<I>, i: number) => void): void
    toArray(): L.Codec.Decoded<I>[]
    [Symbol.iterator](): IterableIterator<L.Codec.Decoded<I>>
  }

  type TaggedCb<K, V> = V extends readonly unknown[]
    ? {
        [T in TagOf<V[number], K>]: (
          v: Bound<Extract<V[number], { shape: { [_ in K & string]: { value: T } } }>>,
        ) => void
      }
    : never
  type TagOf<C, K> = Extract<K extends keyof L.Codec.Decoded<C> ? L.Codec.Decoded<C>[K] : never, string | number>
}

const LenseShapes = new Set<lens.Lensable['label']>([
  'struct',
  'tuple',
  'array',
  'list',
  'lazy',
  'keyed',
  'tagged',
  'padded',
  'framed',
  'typed.array',
  'typed.struct',
])
const isLenseShape = (shape: any): shape is lens.Lensable => LenseShapes.has(shape.label)

// ---------------- Typed-array helpers ----------------
//
// For `typed.array` / `typed.struct` lenses we read/write through a TypedArray
// over a fresh `ArrayBuffer` (sliced from `buf.buffer`). The slice guarantees
// the alignment that `new Ctor(ab)` requires, and lets us byte-swap in place
// when host endianness differs from the wire.
const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
const swap = (b: Uint8Array, n: number) => {
  for (let i = 0; i < b.length; i += n)
    for (let j = 0, k = n - 1; j < k; j++, k--) {
      const t = b[i + j]!
      b[i + j] = b[i + k]!
      b[i + k] = t
    }
}

/** Slice `len` elements out of `buf` at byte offset `start` into a fresh TypedArray. */
const tyView = (Ctor: any, le: boolean, bpe: number, buf: Uint8Array, start: number, len: number): any => {
  const ab = buf.buffer.slice(buf.byteOffset + start, buf.byteOffset + start + len * bpe)
  if (HOST_LE !== le && bpe > 1) swap(new Uint8Array(ab), bpe)
  return new Ctor(ab)
}
