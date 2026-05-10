import { decode, encode, encodeInto } from './rw.js'
import type * as T from './types.js'
import type * as C from './codec.js'

export const lens = <X extends T.Codec<any, any>>(codec: X): Lens<X> =>
  new LensBuilder().build(codec, { type: 'resolved', offset: 0 }) as any

class LensBuilder {
  // Per-buffer decode cache. Stores `[value, end]` keyed by start position.
  // Used by `read` for unsized codecs and by `advance` to chain offsets across
  // dynamic predecessors. Sized codecs bypass the cache entirely (decode is
  // already O(1) and the Map overhead would be pure cost).
  private _cache = new WeakMap<Uint8Array, Map<number, [unknown, number]>>()

  build(codec: T.Codec<any, any>, o: OffsetOf): any {
    const node: any = this.buildNode(codec, o)
    if (!hasKind(codec)) return node
    switch (codec.kind) {
      case 'struct':
        this.buildStruct(node, o, Object.entries(codec.shape))
        break
      case 'tuple': {
        const entries = codec.shape.map((c, i) => [i, c] as [number, T.Codec<any, any>])
        this.buildStruct(node, o, entries)
        node.length = codec.shape.length
        break
      }
      case 'array': {
        const { item, size } = codec.shape
        // Lazy + cached. `array(N, item)` for large N never pays the O(N)
        // build cost up front — only touched indices are materialised.
        const itemSize = isSized(item) ? item.s : 0
        const cache: any[] = new Array(size)
        node.length = size
        node.at = (i: number) => {
          if (i < 0 || i >= size) throw new RangeError(`lens: array index ${i} out of bounds [0, ${size})`)
          return cache[i] ?? (cache[i] = this.build(item, advanceBy(o, i * itemSize)))
        }
        break
      }
      case 'list':
        this.buildList(node, o, codec.shape.item, codec.shape.len)
        break
      case 'set':
        this.buildSet(node, o, codec.shape.item, codec.shape.len)
        break
    }
    return node
  }

  private buildNode(codec: T.Codec<any, any>, o: OffsetOf): any {
    const node: any = {
      codec,
      read: (buf: Uint8Array, base = 0) => this.read(codec, buf, this.startOf(o, buf, base))[0],
      write: (buf: Uint8Array, v: unknown, base = 0) => this.write(codec, buf, this.startOf(o, buf, base), v),
      slice: (buf: Uint8Array, base = 0) => this.slice(codec, buf, this.startOf(o, buf, base)),
    }
    if (o.type === 'resolved') node.offset = o.offset
    if (isSized(codec)) node.size = codec.s
    return node
  }

  private buildStruct(node: any, o: OffsetOf, entries: Iterable<[string | number, T.Codec<any, any>]>) {
    let off = o
    for (const [k, c] of entries) {
      // Eager: assigning via `node[k]=` lets V8 settle into a stable hidden
      // class so hot reads are direct property loads. defineProperty getters
      // (lazy or self-replacing) regress hot reads 10–40× — see bench/probe.ts.
      node[k] = this.build(c, off)
      off = this.advance(off, c)
    }
  }

  private buildList(node: any, o: OffsetOf, item: T.Codec<any, any>, len: T.Codec<number>) {
    node.bind = (buf: Uint8Array, base = 0) => {
      const start = this.startOf(o, buf, base)
      const [length, dataStart] = this.read(len, buf, start) as [number, number]
      const itemStart = isSized(item)
        ? (i: number) => dataStart + i * item.s
        : this.makeUnsizedItemStart(buf, item, length, dataStart)
      const check = (i: number) => {
        if (i < 0 || i >= length) throw new RangeError(`lens: list index ${i} out of bounds [0, ${length})`)
      }
      const at = (i: number) => (check(i), this.read(item, buf, itemStart(i))[0])
      const set = (i: number, v: unknown) => (check(i), this.write(item, buf, itemStart(i), v))
      return {
        length,
        ...(isSized(item) && { size: item.s }),
        at,
        set,
        forEach: this.buildForEach(buf, item, length, dataStart),
        toArray: this.buildToArray(buf, item, length, dataStart),
        *[Symbol.iterator]() {
          for (let i = 0; i < length; i++) yield at(i)
        },
      }
    }
  }

  private buildSet(node: any, o: OffsetOf, item: T.Codec<any, any>, len: T.Codec<number>) {
    node.bind = (buf: Uint8Array, base = 0) => {
      const start = this.startOf(o, buf, base)
      const [length, dataStart] = this.read(len, buf, start) as [number, number]
      const iter = this.buildIterator(buf, item, length, dataStart)
      return {
        length,
        ...(isSized(item) && { size: item.s }),
        forEach: this.buildForEach(buf, item, length, dataStart),
        toArray: this.buildToArray(buf, item, length, dataStart),
        [Symbol.iterator]: iter,
      }
    }
  }

  private buildIterator(buf: Uint8Array, item: T.Codec<any, any>, length: number, dataStart: number) {
    const self = this
    return function* () {
      if (isSized(item)) {
        for (let i = 0; i < length; i++) yield self.read(item, buf, dataStart + i * item.s)[0]
      } else {
        let pos = dataStart
        for (let i = 0; i < length; i++) {
          const [v, next] = self.read(item, buf, pos)
          yield v
          pos = next
        }
      }
    }
  }

  /** For unsized items: walk the item stream once, building an offsets array.
   *  Cached on the bound list so repeat `at()`/`set()` are O(1). */
  private makeUnsizedItemStart(
    buf: Uint8Array,
    item: T.Codec<any, any>,
    length: number,
    dataStart: number,
  ): (i: number) => number {
    const offsets: number[] = new Array(length + 1)
    offsets[0] = dataStart
    for (let i = 0; i < length; i++) offsets[i + 1] = this.read(item, buf, offsets[i]!)[1]
    return (i) => offsets[i]!
  }

  private buildForEach(buf: Uint8Array, item: T.Codec<any, any>, length: number, dataStart: number) {
    return (fn: (v: unknown, i: number) => void) => {
      if (isSized(item)) {
        for (let i = 0; i < length; i++) fn(this.read(item, buf, dataStart + i * item.s)[0], i)
      } else {
        let pos = dataStart
        for (let i = 0; i < length; i++) {
          const [v, next] = this.read(item, buf, pos)
          fn(v, i)
          pos = next
        }
      }
    }
  }

  private buildToArray(buf: Uint8Array, item: T.Codec<any, any>, length: number, dataStart: number) {
    return (): unknown[] => {
      const out = new Array(length)
      if (isSized(item)) {
        for (let i = 0; i < length; i++) out[i] = this.read(item, buf, dataStart + i * item.s)[0]
      } else {
        let pos = dataStart
        for (let i = 0; i < length; i++) {
          const [v, next] = this.read(item, buf, pos)
          out[i] = v
          pos = next
        }
      }
      return out
    }
  }

  /** Decode at `start` → `[value, end]`. Sized codecs bypass the cache (their
   *  decode is already O(1)); unsized codecs are cached so repeat reads and
   *  downstream offset chains amortise. */
  private read(codec: T.Codec<any, any>, buf: Uint8Array, start: number): [unknown, number] {
    if (isSized(codec)) return decode(codec, buf, start) as [unknown, number]
    const m = this.cache(buf)
    let entry = m.get(start)
    if (!entry) m.set(start, (entry = decode(codec, buf, start) as [unknown, number]))
    return entry
  }

  /** Write `value` at `start`. Sized writes go straight to the buffer. Unsized
   *  writes encode to a scratch buffer first and reject if the new encoding
   *  has a different byte length than the existing one — anything else would
   *  silently shift / corrupt downstream bytes. */
  private write(codec: T.Codec<any, any>, buf: Uint8Array, start: number, value: unknown): void {
    if (isSized(codec)) {
      encodeInto(codec, value, buf, start)
      const m = this._cache.get(buf)
      if (m) m.clear() // sized write may invalidate composite reads that span this offset
      return
    }
    const [, oldEnd] = this.read(codec, buf, start)
    const oldLen = oldEnd - start
    const scratch = encode(codec, value)
    if (scratch.length !== oldLen) {
      throw new RangeError(
        `lens: cannot resize ${describeCodec(codec)} in place (was ${oldLen} bytes, would be ${scratch.length})`,
      )
    }
    buf.set(scratch, start)
    const m = this._cache.get(buf)
    if (m) m.clear()
  }

  private slice(codec: T.Codec<any, any>, buf: Uint8Array, start: number): Uint8Array {
    if (isSized(codec)) return buf.subarray(start, start + codec.s)
    const [, end] = this.read(codec, buf, start)
    return buf.subarray(start, end)
  }

  /** Absolute start position of a field. */
  private startOf(o: OffsetOf, buf: Uint8Array, base: number): number {
    return o.type === 'resolved' ? base + o.offset : o.fn(buf, base) + o.add
  }

  /** Given the offset of field `i` and its codec, returns the offset of field
   *  `i+1`. Sized successors don't allocate new closures — they only bump
   *  `add` so chains of sized fields after a single dynamic field collapse
   *  to one closure plus arithmetic. */
  private advance(o: OffsetOf, codec: T.Codec<any, any>): OffsetOf {
    if (isSized(codec)) return advanceBy(o, codec.s)
    const prev = o
    const fn = (buf: Uint8Array, base: number) => this.read(codec, buf, this.startOf(prev, buf, base))[1]
    return { type: 'unresolved', fn, add: 0 }
  }

  private cache(buf: Uint8Array): Map<number, [unknown, number]> {
    let m = this._cache.get(buf)
    if (!m) this._cache.set(buf, (m = new Map()))
    return m
  }
}

type OffsetOf =
  | { type: 'resolved'; offset: number }
  | { type: 'unresolved'; fn: (buf: Uint8Array, base: number) => number; add: number }

/** Add a constant byte amount to an offset without re-walking dynamic
 *  predecessors. Used by sized advance and by `array.at(i)` (`i * itemSize`). */
const advanceBy = (o: OffsetOf, n: number): OffsetOf =>
  o.type === 'resolved' ? { type: 'resolved', offset: o.offset + n } : { type: 'unresolved', fn: o.fn, add: o.add + n }

const isSized = (c: unknown): c is { s: number } => typeof c === 'object' && c !== null && 's' in c

type ShapeKinds = C.StructShape | C.TupleShape | C.ArrayShape | C.ListShape | C.SetShape
const hasKind = (c: unknown): c is ShapeKinds => typeof c === 'object' && c !== null && 'kind' in c

const describeCodec = (c: T.Codec<any, any>): string => (hasKind(c) ? `${c.kind} codec` : 'codec')

// ---------------- Types ----------------
export type Lens<X> = LensBase<X> & Extra<X>

type LensBase<X> = {
  /** Static byte offset within the buffer relative to `base` (default 0).
   *  Present only for lenses sitting at a statically resolvable position; for
   *  fields living after a dynamic predecessor (e.g. `age` in
   *  `struct({ name: utf8, age: uint8 })`), use `read`/`slice` and don't rely
   *  on `offset`. */
  readonly offset?: number
  /** Static byte size; present only for sized codecs. */
  readonly size?: number
  /** The underlying codec this lens was built from. */
  readonly codec: X
  /** Decode the value at this offset. */
  read(buf: Uint8Array, base?: number): T.Decoded<X>
  /** Write a value at this offset (in-place). For unsized codecs the new
   *  encoding must have the same byte length as the existing one — otherwise
   *  this throws `RangeError`. */
  write(buf: Uint8Array, value: T.Encodable<X>, base?: number): void
  /** Return a `Uint8Array` view (zero-copy `subarray`) covering just this
   *  lens's bytes within `buf`. */
  slice(buf: Uint8Array, base?: number): Uint8Array
}

// Composite-shape type augmentations. Discriminated by kind.
type Extra<X> =
  X extends C.StructShape<infer S>
    ? StructLens<S>
    : X extends C.TupleShape<infer T>
      ? TupleLens<T>
      : X extends C.ArrayShape<infer L, infer I>
        ? ArrayLens<L, I>
        : X extends C.ListShape<infer I>
          ? ListLens<I>
          : X extends C.SetShape<infer I>
            ? SetLens<I>
            : object

type StructLens<S> = { readonly [K in keyof S]: Lens<S[K]> }
type TupleLens<T> = { [K in keyof T]: Lens<T[K]> } & { readonly length: number }
type ArrayLens<L, I> = { readonly length: L; at(i: number): Lens<I> }
type ListLens<I> = { bind(buf: Uint8Array, base?: number): BoundList<I> }
type SetLens<I> = { bind(buf: Uint8Array, base?: number): BoundSet<I> }

/** Per-buffer handle for repeat random access into a list. Allocate once
 *  (via `lens.bind(buf)`), reuse across many reads/writes. */
export interface BoundList<I> {
  readonly length: number
  /** Static item size; present only for sized items. */
  readonly size?: number
  at(i: number): T.Decoded<I>
  set(i: number, value: T.Encodable<I>): void
  forEach(fn: (v: T.Decoded<I>, i: number) => void): void
  toArray(): T.Decoded<I>[]
  [Symbol.iterator](): IterableIterator<T.Decoded<I>>
}

/** Per-buffer handle for iteration over a set. Sets are unordered so there's
 *  no `at`/`set` — use `forEach`, `toArray` or iterate. */
export interface BoundSet<I> {
  readonly length: number
  readonly size?: number
  forEach(fn: (v: T.Decoded<I>, i: number) => void): void
  toArray(): T.Decoded<I>[]
  [Symbol.iterator](): IterableIterator<T.Decoded<I>>
}
