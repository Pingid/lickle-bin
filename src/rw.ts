import { Codec, Decoded, Encoder, Reader, Sized, Writer } from './types.js'
import { ShapeKinds, isSized } from './lib/index.js'

/** Writer that owns its buffer and exposes `flush()` to return the written bytes. */
export type FlushWriter = Writer & { flush: () => Uint8Array }

/** Returns the encoded byte length of `value` without retaining the encoded bytes. */
export const measure = <T>(codec: Codec<T>, value: T): number => {
  if ('s' in codec) return (codec as Sized<number, any, any>).s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

/** Encodes `value` and returns the bytes; reuses `w` when given, otherwise allocates. */
export const encode = <T>(codec: Codec<T>, value: T, w?: FlushWriter): Uint8Array => {
  if (w) {
    codec.e(w, value)
    return w.flush()
  }
  if (isSized(codec)) {
    const s = (codec as Sized<any>).s
    const buf = new Uint8Array(s)
    const wr: FlushWriter = {
      buf,
      dv: new DataView(buf.buffer),
      pos: 0,
      ensure: _throwGrow,
      flush() {
        return this.buf
      },
    }
    codec.e(wr, value)
    return buf
  }
  const wr = writer()
  codec.e(wr, value)
  return wr.flush()
}

/** Encodes `value` into `buf` at `offset`; returns the new write position. The buffer is not resized. */
export const encodeInto = <T>(codec: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const w: Writer = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: offset,
    ensure: _throwGrow,
  }
  codec.e(w, value)
  return w.pos
}

/** Writes `value` to an existing writer using `codec`; useful for stitching multiple codecs into one buffer. */
export const write = <E, W extends Writer>(w: W, codec: Encoder<E>, value: E): void => codec.e(w, value)

/** Options accepted by `writer(buf, opts)`. */
export type WriterOptions = {
  /** Make `grow()` a true no-op when you've proven capacity ahead of time. */
  trust?: boolean
}

/**
 * Creates a `FlushWriter`.
 *
 * - `writer()` allocates a 256-byte buffer that doubles on demand.
 * - `writer(size)` preallocates exactly `size` bytes; writes past `size` throw.
 * - `writer(buf)` wraps an existing buffer; writes past `buf.length` throw `RangeError`.
 *   Pass `{ trust: true }` for a true no-op `grow` when capacity is guaranteed.
 *
 * For an `ArrayBuffer` slice, pass `new Uint8Array(ab, offset, length)`.
 */
export const writer: {
  (): FlushWriter
  (size: number): FlushWriter
  (buf: Uint8Array, opts?: WriterOptions): FlushWriter
} = (arg?: number | Uint8Array, opts?: WriterOptions): FlushWriter => {
  if (arg instanceof Uint8Array) {
    return {
      buf: arg,
      dv: new DataView(arg.buffer, arg.byteOffset, arg.byteLength),
      pos: 0,
      ensure: opts?.trust ? _noopGrow : _throwGrow,
      flush() {
        return this.buf.subarray(0, this.pos)
      },
    }
  }
  if (typeof arg === 'number') {
    const buf = new Uint8Array(arg)
    return {
      buf,
      dv: new DataView(buf.buffer),
      pos: 0,
      ensure: _throwGrow,
      flush() {
        return this.buf.subarray(0, this.pos)
      },
    }
  }
  const w: FlushWriter = {
    buf: new Uint8Array(256),
    dv: undefined as any,
    pos: 0,
    ensure(n) {
      if (this.pos + n <= this.buf.length) return
      let cap = this.buf.length
      while (this.pos + n > cap) cap *= 2
      const next = new Uint8Array(cap)
      next.set(this.buf.subarray(0, this.pos))
      this.buf = next
      this.dv = new DataView(next.buffer)
    },
    flush() {
      return this.buf.slice(0, this.pos)
    },
  }
  w.dv = new DataView(w.buf.buffer)
  return w
}

const _noopGrow = () => {}
function _throwGrow(this: Writer, n: number) {
  if (this.pos + n > this.buf.length) {
    throw new RangeError(`writer: out of space (need ${n}, have ${this.buf.length - this.pos})`)
  }
}

/** Decodes one value from `bytes` and returns `[value, bytesRead]`; pass an offset or `ReaderOptions`. */
export const decode = <T>(codec: Codec<T>, value: Uint8Array, opts: ReaderOptions | number = 0): [T, number] => {
  const r = reader(value, opts)
  const startPos = r.pos
  try {
    if (isSized(codec)) r.ensure(codec.s)
    return [codec.d(r), r.pos]
  } catch (e) {
    // Trace mode: lift any stray RangeError into a DecodeError so the user always sees the trace contract.
    if (r.trace && !(e instanceof DecodeError)) {
      const err = new DecodeError(startPos, e)
      err.codec = codec
      throw err
    }
    throw e
  }
}

/** Decodes a sequence of codecs from an existing reader; returns a tuple of their values. */
export const read = <const A extends Codec<any, any>[]>(r: Reader, ...codes: A): { [K in keyof A]: Decoded<A[K]> } =>
  codes.map((c) => c.d(r)) as any

/** Options accepted by `reader` / `decode`. */
export type ReaderOptions = {
  /** Byte offset to start reading from. */
  offset?: number
  /** Skip bounds checks for a small speedup; only safe for bytes you produced yourself. */
  trust?: boolean
  /** Track the field path so failures throw a `DecodeError` with location info. */
  trace?: boolean
}

/** Creates a `Reader` over `buf`. Pass a number as a shorthand for `{ offset }`. */
export const reader = (buf: Uint8Array, opts: ReaderOptions | number = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  const r: Reader = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
    ensure: o.trust && !o.trace ? _noopExpected : _checkExpected,
    trace: !!o.trace,
  }
  return r
}

const _checkExpected = function (this: Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
const _noopExpected = () => {}

/** Error thrown when a trace-mode decode fails; `path` and `offset` locate the failure. */
export class DecodeError extends Error {
  public path: (string | number)[] = []
  public codec: Codec<any> | undefined

  static traceChild<T>(r: Reader, parent: Codec<any>, child: Codec<T>, seg: string | number | undefined) {
    const start = r.pos
    try {
      if (isSized(child)) r.ensure(child.s)
      const v = child.d(r)
      return v
    } catch (e) {
      if (e instanceof DecodeError) {
        if (seg !== undefined) {
          e.path.unshift(seg)
          e._fmt()
        }
        e.codec = parent
        throw e
      }
      const err = new DecodeError(start, e, seg)
      err.codec = parent
      throw err
    }
  }

  constructor(
    public offset: number,
    cause: unknown,
    at?: string | number,
  ) {
    super('DecodeError', { cause })
    this.name = 'DecodeError'
    if (at !== undefined) this.path.push(at)
    this._fmt()
  }

  private _fmt() {
    const p = this.path.map((s, i) => (typeof s === 'number' ? `[${s}]` : i === 0 ? s : `.${s}`)).join('')
    const c = this.cause instanceof Error ? this.cause.message : String(this.cause)
    this.message = `failed decoding '${p}' at offset ${this.offset}: ${c}`
  }

  /**
   * Pretty-prints the failure as a header line plus a tree that walks `path` down `codec`,
   * showing each level's kind and marking the failing leaf — useful for `console.log(e.debug())`.
   *
   * When the leaf is a sized composite (the pre-check rejected the whole block), keeps
   * drilling using each field's `.s` to point at the specific sub-codec that would have
   * overrun the buffer.
   */
  debug(): string {
    if (!this.codec) return this.message
    return `${this.message}\n${_trace(this.codec, this.path, _avail(this.cause, this.offset))}`
  }
}

/** Bytes available where the failing read began, parsed from the RangeError thrown by `r.expects`. */
const _avail = (cause: unknown, offset: number): number | undefined => {
  if (!(cause instanceof Error)) return
  const m = /got (\d+)/.exec(cause.message)
  return m ? Number(m[1]) - offset : undefined
}

/** Renders `codec` and a `└─` chain down `path`, marking the deepest reachable node as failed. */
const _trace = (codec: Codec<any>, path: (string | number)[], avail?: number): string => {
  const out = [_kind(codec)]
  let cur: Codec<any> | undefined = codec
  let depth = 0
  for (let i = 0; i < path.length; i++) {
    cur = cur && _step(cur, path[i]!)
    out.push(`${'  '.repeat(i)}└─ ${_seg(path[i]!)}: ${cur ? _kind(cur) : '???'}`)
    depth = i + 1
    if (!cur) break
  }
  if (cur && avail !== undefined) out.push(..._drill(cur, avail, depth))
  out[out.length - 1] += '  ← failed'
  return out.join('\n')
}

/** Short label for a codec node in the trace tree. */
const _kind = (c: Codec<any>): string => (isShape(c) ? c.label : isSized(c) ? `<${(c as Sized<any>).s}B>` : '<dyn>')

const _seg = (s: string | number): string => (typeof s === 'number' ? `[${s}]` : `.${s}`)

/** Follows one `path` segment from `c` into its child codec, or `undefined` if not navigable. */
const _step = (c: Codec<any>, seg: string | number): Codec<any> | undefined => {
  if (!isShape(c)) return
  switch (c.label) {
    case 'struct':
      return c.shape[seg]
    case 'list':
    case 'set':
    case 'array':
      return c.shape.item
    case 'tuple':
      return c.shape[seg as number]
    case 'map':
      return c.shape.value
    case 'overlay-keyed':
      return c.shape.variants[seg]
    case 'overlay-tagged':
      return c.shape.variants.find((v) => Object.values(v.shape).some((l) => l?.value === seg)) as any
    case 'lazy':
    case 'padded':
    case 'framed':
      return _step(c.shape.inner, seg)
    default:
      return
  }
}

/**
 * Continues the trace into a sized composite that failed its own pre-check, using `.s`
 * to identify the specific field/element whose end would have crossed `avail`.
 *
 * Skipped for kinds that need wire data to resolve (overlay/tagged variants), or when
 * a dynamic field intervenes before the overrun point.
 */
const _drill = (c: Codec<any>, avail: number, depth: number): string[] => {
  if (!isShape(c)) return []
  const pre = '  '.repeat(depth)
  const into = (seg: string, child: Codec<any>, used: number): string[] => [
    `${pre}└─ ${seg}: ${_kind(child)}`,
    ..._drill(child, avail - used, depth + 1),
  ]
  switch (c.label) {
    case 'lazy':
    case 'padded':
    case 'framed':
      return _drill(c.shape.inner, avail, depth)
    case 'struct':
    case 'tuple': {
      const entries: [string, Codec<any>][] =
        c.label === 'struct' ? Object.entries(c.shape) : c.shape.map((v, i) => [`[${i}]`, v as Codec<any>])
      let acc = 0
      for (const [k, child] of entries) {
        if (!isSized(child)) return []
        const cs = (child as Sized<any>).s
        if (acc + cs > avail) return into(c.label === 'struct' ? `.${k}` : k, child, acc)
        acc += cs
      }
      return []
    }
    case 'array': {
      const { item, size } = c.shape
      const cs = (item as Sized<any>).s
      const i = Math.floor(avail / cs)
      return i < size ? into(`[${i}]`, item, i * cs) : []
    }
    default:
      return []
  }
}

const isShape = (c: unknown): c is ShapeKinds =>
  typeof c === 'object' && c !== null && 'label' in (c as any) && 'shape' in (c as any)
