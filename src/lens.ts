import { decode, encodeInto } from './rw.js'
import type * as T from './types.js'
import type * as C from './codec.js'

export const lens = <X extends T.Codec<any, any>>(codec: X): Lens<X> =>
  new LensBuilder().build(codec, { type: 'resolved', offset: 0 }) as any

class LensBuilder {
  private _cache = new WeakMap<Uint8Array, Map<number, [unknown, number]>>()

  build(codec: T.Codec<any, any>, o: OffsetOf): any {
    const node: any = this.buildNode(codec, o)
    if (!hasKind(codec)) return node
    if (codec.kind === 'struct') this.buildStruct(node, o, Object.entries(codec.shape))
    if (codec.kind === 'tuple') {
      const entries = codec.shape.map((c, i) => [i, c] as [number, T.Codec<any, any>])
      this.buildStruct(node, o, entries)
    }
    if (codec.kind === 'list') this.buildList(node, o, codec.shape.item, codec.shape.len)
    if (codec.kind === 'set') this.buildSet(node, o, codec.shape.item, codec.shape.len)
    return node
  }

  private buildNode(codec: T.Codec<any, any>, o: OffsetOf): any {
    const node: any = {
      codec,
      read: (buf: Uint8Array, base = 0) => this.read(codec, buf, this.startOf(o, buf, base))[0],
      write: (buf: Uint8Array, v: unknown, base = 0) => this.write(codec, buf, this.startOf(o, buf, base), v),
    }
    if (o.type === 'resolved') node.offset = o.offset
    if (isSized(codec)) node.size = codec.s
    return node
  }

  private buildStruct(node: any, o: OffsetOf, entries: Iterable<[string | number, T.Codec<any, any>]>) {
    let off = o
    for (const [k, c] of entries) {
      node[k] = this.build(c, off)
      off = this.advance(off, c)
    }
  }

  private buildList(node: any, o: OffsetOf, item: T.Codec<any, any>, len: T.Codec<number>) {
    node.bind = (buf: Uint8Array, base = 0) => {
      const start = this.startOf(o, buf, base)
      const [length, dataStart] = this.read(len, buf, start) as [number, number]
      const posOf = (i: number): number => (i === 0 ? dataStart : this.read(item, buf, posOf(i - 1))[1])
      const itemStart = isSized(item) ? (i: number) => dataStart + i * item.s : posOf
      return {
        length,
        ...(isSized(item) && { size: item.s }),
        at: (i: number) => this.read(item, buf, itemStart(i))[0],
        set: (i: number, v: unknown) => this.write(item, buf, itemStart(i), v),
        forEach: this.buildForEach(buf, item, length, dataStart),
        toArray: this.buildToArray(buf, item, length, dataStart),
      }
    }
  }

  private buildSet(node: any, o: OffsetOf, item: T.Codec<any, any>, len: T.Codec<number>) {
    node.bind = (buf: Uint8Array, base = 0) => {
      const start = this.startOf(o, buf, base)
      const [length, dataStart] = this.read(len, buf, start) as [number, number]
      return {
        length,
        ...(isSized(item) && { size: item.s }),
        forEach: this.buildForEach(buf, item, length, dataStart),
        toArray: this.buildToArray(buf, item, length, dataStart),
      }
    }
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

  /** Decode at `start` → `[value, endPos]`, cached by start position. */
  private read(codec: T.Codec<any, any>, buf: Uint8Array, start: number): [unknown, number] {
    const m = this.cache(buf)
    let entry = m.get(start)
    if (!entry) m.set(start, (entry = decode(codec, buf, start) as [unknown, number]))
    return entry
  }

  private write(codec: T.Codec<any, any>, buf: Uint8Array, offset: number, v: unknown): void {
    encodeInto(codec, v, buf, offset)
    const m = this.cache(buf)
    m.delete(offset)
    if (!isSized(codec)) m.clear()
  }

  /** Absolute start position of a field. */
  private startOf(o: OffsetOf, buf: Uint8Array, base: number): number {
    return o.type === 'resolved' ? base + o.offset : o.fn(buf, base) + o.add
  }

  /** Given the offset of field `i` and its codec, returns the offset of field `i+1`.
   *  Sized successors never allocate new closures — they only increment `add`. */
  private advance(o: OffsetOf, codec: T.Codec<any, any>): OffsetOf {
    if (isSized(codec)) {
      if (o.type === 'resolved') return { type: 'resolved', offset: o.offset + codec.s }
      return { type: 'unresolved', fn: o.fn, add: o.add + codec.s }
    }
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
  | { type: 'resolved'; path?: Path | undefined; offset: number }
  | { type: 'unresolved'; path?: Path | undefined; fn: (buf: Uint8Array, base: number) => number; add: number }

type Path = { key?: string | number | undefined; parent?: Path | undefined }
const path = (p?: Path | undefined): string =>
  p ? (p?.parent ? `${path(p.parent)}.${p.key}` : (p?.key?.toString() ?? '')) : ''

// ---------------- Types ----------------
export type Lens<X> = (X extends T.Sized<any, any, any> ? SizedBase<X> : UnsizedBase<X>) & Extra<X>

type SizedBase<X> = {
  /** Static byte offset within the buffer, relative to `base` (default 0). */
  readonly offset: number
  /** Static byte size; 0 for dynamic codecs. */
  readonly size: number
  /** The underlying codec this lens was built from. */
  readonly codec: X
  /** Decode the value at this offset. */
  read(buf: Uint8Array, base?: number): T.Decoded<X>
  /** Write a value at this offset (in-place). For dynamic codecs the buffer
   * must have room for the encoded form; lists/sets enforce same length. */
  write(buf: Uint8Array, value: T.Encodable<X>, base?: number): void
}

type UnsizedBase<X> = {
  /** The underlying codec this lens was built from. */
  readonly codec: X
  /** Decode the value at this offset. */
  read(buf: Uint8Array, base?: number): T.Decoded<X>
  /** Write a value at this offset (in-place). For dynamic codecs the buffer
   * must have room for the encoded form; lists/sets enforce same length. */
  write(buf: Uint8Array, value: T.Encodable<X>, base?: number): void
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
            : T.Decoded<X>

type StructLens<S> = { readonly [K in keyof S]: Lens<S[K]> }
type TupleLens<T> = { [K in keyof T]: Lens<T[K]> }
type ArrayLens<L, I> = { readonly length: L; at(i: number): Lens<I> }
type ListLens<I> = I extends T.Sized<any, any, any> ? Bind<SizedItemLens<I>> : Bind<UnsizedItemLens<I>>
type SetLens<I> = I extends T.Sized<any, any, any> ? Bind<SizedItemLens<I>> : Bind<UnsizedItemLens<I>>

type Bind<T> = { bind(buf: Uint8Array, base?: number): T }

/** Per-buffer handle for repeat random access into a list. Allocate once
 * (via `lens.bind(buf)`), reuse across many reads/writes. */
export interface UnsizedItemLens<I> {
  readonly length: number
  at(i: number): T.Decoded<I>
  set(i: number, value: T.Encodable<I>): void
  forEach(fn: (v: T.Decoded<I>, i: number) => void): void
  toArray(): T.Decoded<I>[]
}

export interface SizedItemLens<I> {
  readonly length: number
  readonly size: number
  at(i: number): T.Decoded<I>
  set(i: number, value: T.Encodable<I>): void
  forEach(fn: (v: T.Decoded<I>, i: number) => void): void
  toArray(): T.Decoded<I>[]
}

const isSized = (c: unknown): c is { s: number } => typeof c === 'object' && c !== null && 's' in c

type ShapeKinds = C.StructShape | C.TupleShape | C.ArrayShape | C.ListShape | C.SetShape
const hasKind = (c: unknown): c is ShapeKinds => typeof c === 'object' && c !== null && 'kind' in c
