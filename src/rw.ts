import { Codec, Decoded, Encoder, Reader, Sized, Trace, Writer } from './types.js'
import { isSized } from './bin.js'

export type FlushWriter = Writer & { flush: () => Uint8Array }

export const measure = <T>(codec: Codec<T>, value: T): number => {
  if ('s' in codec) return (codec as Sized<number, any, any>).s
  const w = writer()
  codec.e(w, value)
  return w.pos
}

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
      grow() {},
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

export const encodeInto = <T>(codec: Codec<T>, value: T, buf: Uint8Array, offset = 0): number => {
  const w: Writer = {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: offset,
    grow() {},
  }
  codec.e(w, value)
  return w.pos
}

export const write = <E, W extends Writer>(w: W, codec: Encoder<E>, value: E): void => codec.e(w, value)

export const writer = (size?: number): FlushWriter => {
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    return {
      buf,
      dv: new DataView(buf.buffer),
      pos: 0,
      grow() {},
      flush() {
        return this.buf
      },
    }
  }
  const w: FlushWriter = {
    buf: new Uint8Array(256),
    dv: undefined as any,
    pos: 0,
    grow(n) {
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

/** Decode a value from a `Uint8Array` using `codec`. The third argument is
 * either a starting byte offset or a {@link ReaderOptions} object. For
 * reader-first decoding (resuming a cursor), use {@link read} instead. */
export const decode = <T>(codec: Codec<T>, value: Uint8Array, opts: ReaderOptions | number = 0): [T, number] => {
  const r = reader(value, opts)
  return [codec.d(r), r.pos]
}

export const read = <const A extends Codec<any, any>[], R extends Reader>(
  r: R,
  ...codes: A
): { [K in keyof A]: Decoded<A[K]> } => codes.map((c) => c.d(r)) as any

export type ReaderOptions = {
  /** The offset to start reading from. */
  offset?: number
  /**
   * `trust: true` installs a no-op `expected`, skipping all bounds checks. Use
   * only when you fully trust the input bytes (e.g. you produced them yourself
   * in the same process). Saves the per-primitive method call but UB on bad input.
   */
  trust?: boolean
  /**
   * `trace: true` wraps each child decode call in a try/catch that attaches
   * the field path and byte offset to thrown errors. Useful when debugging
   * decoding of untrusted input. Has a small per-call cost; off by default.
   */
  trace?: boolean
}

export const reader = (buf: Uint8Array, opts: ReaderOptions | number = 0): Reader => {
  const o = typeof opts === 'number' ? { offset: opts } : opts
  return {
    buf,
    dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    pos: o.offset ?? 0,
    end: buf.byteLength,
    expected: o.trace ? _traceExpected : o.trust ? _noopExpected : _checkExpected,
    trace: o.trace ? { path: [] } : undefined,
  }
}

const _checkExpected = function (this: Reader, n: number) {
  if (this.pos + n > this.end) throw new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`)
}
const _noopExpected = () => {}

// In trace mode, `expected` throws a path-tagged DecodeError instead of a
// plain RangeError so the failure site can be located inside the codec tree.
const _traceExpected = function (this: Reader, n: number) {
  if (this.pos + n > this.end) {
    throw new DecodeError(
      this.trace!.path.slice(),
      this.pos,
      new RangeError(`Expected ${this.pos + n} bytes, got ${this.end}`),
    )
  }
}

/**
 * Helper for composite `d` functions to descend into a child while in trace
 * mode. Pushes `seg` on the reader's path stack, calls `c.d(r)`, pops on
 * success, or wraps foreign errors in a `DecodeError` on failure.
 *
 * Composites use this only on the trace branch; the default branch keeps
 * direct `c.d(r)` calls so the IC at the call site stays monomorphic per
 * composite.
 *
 * Note: no pre-bounds-check is performed here so that composite children
 * keep drilling into their own structure on truncated input. Sized leaves
 * still throw `RangeError` via DataView and we catch + wrap with the
 * segment already on the path stack.
 */
export const traceChild = <T>(r: Reader, t: Trace, c: { d: (r: Reader) => T }, seg: string | number): T => {
  t.path.push(seg)
  const start = r.pos
  try {
    const v = c.d(r)
    t.path.pop()
    return v
  } catch (e) {
    if (e instanceof DecodeError) throw e
    throw new DecodeError(t.path.slice(), start, e)
  }
}

/** Error thrown when decoding fails (with `trace: true`), carrying the field
 * path and byte offset where the failure occurred. */
export class DecodeError extends Error {
  constructor(
    public path: (string | number)[],
    public offset: number,
    cause: unknown,
  ) {
    super('', { cause })
    this.name = 'DecodeError'
    this._fmt()
  }
  /** @internal */
  _fmt() {
    const p = this.path.map((s, i) => (typeof s === 'number' ? `[${s}]` : i === 0 ? s : `.${s}`)).join('')
    const c = this.cause instanceof Error ? this.cause.message : String(this.cause)
    this.message = `failed decoding '${p}' at offset ${this.offset}: ${c}`
  }
}
