import { Kernel, ReadResult, Ret } from './kernel.js'

export type Cursor<K extends Kernel> = {
  buf: K['Buf']
  pos: K['Num']
  view: {
    getUint32(off: K['Num'], le?: boolean): Ret<K['hkt'], number>
    setUint32(off: K['Num'], v: K['Num'], le?: boolean): void
  }
  add(a: K['Num'], b: K['Num']): K['Num']
}

export type Writer<K extends Kernel> = {
  write: (size: K['Num'], fn: (c: Cursor<K>) => void) => void
  ops: {
    encodeUtf8: (v: K['Str']) => K['Buf']
  }
}

export type Reader<K extends Kernel> = {
  read: <T>(size: K['Num'], fn: (c: Cursor<K>) => T) => Ret<K['hkt'], T>
  ops: {
    decodeUtf8: (v: K['Buf']) => Ret<K['hkt'], string>
  }
}

/**
 * A Generic Encoder.
 * @template K - The Kernel (Runtime or JIT)
 * @template E - The generic data type (e.g., number, string, { x: number })
 */
export type Encoder<K extends Kernel, E> = {
  e: (w: Writer<K>, value: Ret<K['hkt'], E>) => void
}

/**
 * A Generic Decoder.
 */
export type Decoder<K extends Kernel, D> = {
  d: (r: Reader<K>) => Ret<K['hkt'], D>
}

export type NumDecoder<K extends Kernel> = { d: (r: Reader<K>) => K['Num'] }

/**
 * A Generic Codec (Combined).
 */
export type Codec<K extends Kernel, D, E = D> = Decoder<K, D> & Encoder<K, E>

/** Codec with fixed byte size. */
export type FixedSize<K extends Kernel, S extends number, D, E = D> = Codec<K, D, E> & { s: S }
