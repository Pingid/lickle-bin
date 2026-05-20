import * as L from '../lib/index.js'
import { framed } from './wrap.js'

/** Length-prefixed byte slice */
export const bytes = (p?: L.LenOpt) => framed(typed(Uint8Array), p)

export declare namespace typed {
  export type Constructor =
    | Uint8ArrayConstructor
    | Int8ArrayConstructor
    | Uint16ArrayConstructor
    | Int16ArrayConstructor
    | Uint32ArrayConstructor
    | Int32ArrayConstructor
    | Float32ArrayConstructor
    | Float64ArrayConstructor
    | BigInt64ArrayConstructor
    | BigUint64ArrayConstructor

  export type Shape<A extends Constructor> = L.codec.Shape<'typed', { constructor: A; le: boolean }>
  export type Codec<A extends Constructor> = Shape<A> & L.codec.Unframed<InstanceType<A>>
}

/**
 * Codec for a numeric `TypedArray` (e.g. `Uint16Array`); endianness defaults to little-endian.
 *
 * Unsized on the wire — decode consumes all remaining bytes in the frame. Wrap in `framed`/`sized` to delimit.
 */
export const typed = <A extends typed.Constructor>(Ctor: A, littleEndian?: boolean): typed.Codec<A> => {
  const bpe = BPE.get(Ctor)!
  const le = littleEndian ?? true
  const needsSwap = HOST_LE !== le && bpe > 1
  return {
    label: 'typed',
    unbounded: true,
    shape: { constructor: Ctor, le },
    e: (w, v) => {
      const byteLen = v.length * bpe
      w.ensure(byteLen)
      w.buf.set(new Uint8Array(v.buffer, v.byteOffset, byteLen), w.pos)
      if (needsSwap) swap(w.buf.subarray(w.pos, w.pos + byteLen), bpe)
      w.pos += byteLen
    },
    d: (r) => {
      const copy = r.buf.slice(r.pos, r.end)
      if (needsSwap) swap(copy, bpe)
      r.pos = r.end
      return new Ctor(copy.buffer) as InstanceType<A>
    },
  }
}

const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

const BPE = new Map<typed.Constructor, number>([
  [Uint8Array, 1],
  [Int8Array, 1],
  [Uint16Array, 2],
  [Int16Array, 2],
  [Uint32Array, 4],
  [Int32Array, 4],
  [Float32Array, 4],
  [Float64Array, 8],
  [BigInt64Array, 8],
  [BigUint64Array, 8],
])

// In-place byte swap. Cheaper than per-element DataView when host ≠ wire.
const swap = (b: Uint8Array, n: number) => {
  if (n < 2) return
  for (let i = 0; i < b.length; i += n)
    for (let j = 0, k = n - 1; j < k; j++, k--) {
      const t = b[i + j]!
      b[i + j] = b[i + k]!
      b[i + k] = t
    }
}
