import { Codec, Unframed, Reader, Size, Sized, Writer, Labeled, Label } from '../types.js'
// import * as is from './guard.js'

export const isSized = <D, E = D, S extends number = number>(c: Codec<D, E>): c is Size<S> & Codec<D, E> => 's' in c
export const noop = () => {}

export const _sz = (c: Codec<any>): number => (isSized(c) ? (c as Sized<any>).s : 0)
export const _grow = (w: Writer, n: number) => w.pos + n > w.buf.length && w.ensure(n)

/** Largest non-negative integer a length codec can represent (varint caps at `2^32 − 1`). */
export const _lenMax = (lc: Codec<number>): number => {
  if (!isSized(lc)) return 0xffffffff
  const s = (lc as Sized<any>).s
  return s >= 7 ? Number.MAX_SAFE_INTEGER : 2 ** (s * 8) - 1
}
export const _assertLenMax = (lc: Codec<number>, length: number) => {
  if (length - 1 > _lenMax(lc)) {
    throw new RangeError(`${length} exceeds codec value range`)
  }
}

/** Write a 1-byte "present" marker (`1`) */
export const _wPresent = (w: Writer, ins: number) => {
  if (w.pos + 1 + ins > w.buf.length) w.ensure(1 + ins)
  w.dv.setUint8(w.pos, 1)
  w.pos += 1
}

/** Write a 1-byte unsigned integer */
export const _wu8 = (w: Writer, v: number) => {
  if (w.pos + 1 > w.buf.length) w.ensure(1)
  w.dv.setUint8(w.pos, v)
  w.pos += 1
}

/** Read a 1-byte unsigned integer */
export const ru8 = (r: Reader): number => {
  const v = r.dv.getUint8(r.pos)
  r.pos += 1
  return v
}

// export const _litTags = <T>(codecs: Literal<T>[], tag?: Codec<number>): Codec<T, T> => {
//   const valueToIdx = new Map<any, number>()
//   let tagC = tag ?? _u8c

//   for (let i = 0; i < codecs.length; i++) {
//     valueToIdx.set(codecs[i]!.value, i)
//   }
//   const c: Codec<any, any> = {} as any

//   if (isSized(tagC)) {
//     ;(c as Sized<any>).s = tagC.s
//     c.e = (w: Writer, v: any) => {
//       w.ensure(tagC.s)
//       const idx = valueToIdx.get(v)!
//       tagC.e(w, idx)
//     }
//     c.d = (r: Reader) => {
//       r.ensure(tagC.s)
//       const idx = tagC.d(r)
//       return codecs[idx]!.value
//     }
//   }

//   c.e = (w: Writer, v: any) => {
//     const idx = valueToIdx.get(v)!
//     tagC.e(w, idx)
//   }
//   c.d = (r: Reader) => {
//     const idx = tagC.d(r)
//     return codecs[idx]!.value
//   }

//   return c
// }

type Scalar<N extends string, S extends number = number, D = number, E = D> = Labeled<N> & Sized<D, E, S>

// ---------------- Scalars ----------------

export const _bool: Scalar<'bool', 1, boolean> = {
  label: 'bool',
  s: 1,
  e: (w, v) => (w.dv.setUint8(w.pos, v ? 1 : 0), (w.pos += 1)),
  d: (r) => ru8(r) !== 0,
}

export const _u8c: Scalar<'u8', 1> = {
  label: 'u8',
  s: 1,
  e: (w, v) => (w.dv.setUint8(w.pos, v), (w.pos += 1)),
  d: (r) => r.dv.getUint8((r.pos += 1) - 1),
}

export const _i8c: Scalar<'i8', 1> = {
  label: 'i8',
  s: 1,
  e: (w, v) => (w.dv.setInt8(w.pos, v), (w.pos += 1)),
  d: (r) => r.dv.getInt8((r.pos += 1) - 1),
}

export const _u16Be: Scalar<'u16Be', 2> = {
  label: 'u16Be',
  s: 2,
  e: (w, v) => (w.dv.setUint16(w.pos, v, false), (w.pos += 2)),
  d: (r) => r.dv.getUint16((r.pos += 2) - 2, false),
}
export const _u16Le: Scalar<'u16Le', 2> = {
  label: 'u16Le',
  s: 2,
  e: (w, v) => (w.dv.setUint16(w.pos, v, true), (w.pos += 2)),
  d: (r) => r.dv.getUint16((r.pos += 2) - 2, true),
}

export const _i16Be: Scalar<'i16Be', 2> = {
  label: 'i16Be',
  s: 2,
  e: (w, v) => (w.dv.setInt16(w.pos, v, false), (w.pos += 2)),
  d: (r) => r.dv.getInt16((r.pos += 2) - 2, false),
}
export const _i16Le: Scalar<'i16Le', 2> = {
  label: 'i16Le',
  s: 2,
  e: (w, v) => (w.dv.setInt16(w.pos, v, true), (w.pos += 2)),
  d: (r) => r.dv.getInt16((r.pos += 2) - 2, true),
}

export const _u32Be: Scalar<'u32Be', 4> = {
  label: 'u32Be',
  s: 4,
  e: (w, v) => (w.dv.setUint32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getUint32((r.pos += 4) - 4, false),
}
export const _u32Le: Scalar<'u32Le', 4> = {
  label: 'u32Le',
  s: 4,
  e: (w, v) => (w.dv.setUint32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getUint32((r.pos += 4) - 4, true),
}

export const _i32Be: Scalar<'i32Be', 4> = {
  label: 'i32Be',
  s: 4,
  e: (w, v) => (w.dv.setInt32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getInt32((r.pos += 4) - 4, false),
}
export const _i32Le: Scalar<'i32Le', 4> = {
  label: 'i32Le',
  s: 4,
  e: (w, v) => (w.dv.setInt32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getInt32((r.pos += 4) - 4, true),
}

export const _f32Be: Scalar<'f32Be', 4> = {
  label: 'f32Be',
  s: 4,
  e: (w, v) => (w.dv.setFloat32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getFloat32((r.pos += 4) - 4, false),
}
export const _f32Le: Scalar<'f32Le', 4> = {
  label: 'f32Le',
  s: 4,
  e: (w, v) => (w.dv.setFloat32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getFloat32((r.pos += 4) - 4, true),
}

export const _f64Be: Scalar<'f64Be', 8> = {
  label: 'f64Be',
  s: 8,
  e: (w, v) => (w.dv.setFloat64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getFloat64((r.pos += 8) - 8, false),
}
export const _f64Le: Scalar<'f64Le', 8> = {
  label: 'f64Le',
  s: 8,
  e: (w, v) => (w.dv.setFloat64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getFloat64((r.pos += 8) - 8, true),
}

export const _bi64Be: Scalar<'bi64Be', 8, bigint> = {
  label: 'bi64Be',
  s: 8,
  e: (w, v) => (w.dv.setBigInt64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getBigInt64((r.pos += 8) - 8, false),
}
export const _bi64Le: Scalar<'bi64Le', 8, bigint> = {
  label: 'bi64Le',
  s: 8,
  e: (w, v) => (w.dv.setBigInt64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getBigInt64((r.pos += 8) - 8, true),
}

export const _bu64Be: Scalar<'bu64Be', 8, bigint> = {
  label: 'bu64Be',
  s: 8,
  e: (w, v) => (w.dv.setBigUint64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getBigUint64((r.pos += 8) - 8, false),
}
export const _bu64Le: Scalar<'bu64Le', 8, bigint> = {
  label: 'bu64Le',
  s: 8,
  e: (w, v) => (w.dv.setBigUint64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getBigUint64((r.pos += 8) - 8, true),
}

export const _varint: Labeled<'varint'> & Codec<number> = {
  label: 'varint',
  e: (w, v) => {
    if (v < 0 || v > 0xffffffff) throw new RangeError(`varint: ${v} out of range [0, 0xffffffff]`)
    const s = v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5
    w.ensure(s)
    let o = w.pos
    while (v >= 0x80) {
      w.dv.setUint8(o++, (v & 0x7f) | 0x80)
      v >>>= 7
    }
    w.dv.setUint8(o, v)
    w.pos += s
  },
  d: (r) => {
    let v = 0
    let s = 0
    let b: number
    do {
      r.ensure(1)
      b = ru8(r)
      v |= (b & 0x7f) << s
      s += 7
    } while (b & 0x80)
    return v >>> 0
  },
}

// ---------------- Higher level codecs ----------------

/** Length prefix encode */
export const _lpe = <E>(inner: Codec<any, E>, lp?: Codec<number>) => {
  const lc = lp ?? _varint
  const lcSized = isSized(lc)
  const lcS = lcSized ? (lc as Sized<number, number, number>).s : 0
  const maxLen = lcSized ? lcS : 5
  const lenCap = _lenMax(lc)
  const innerS = _sz(inner)

  // Sized inner: prefix length is known up-front, no temp-slot dance needed.
  // (Buffer needs only the exact final byte count.)
  if (innerS) {
    if (innerS > lenCap) {
      throw new RangeError(`framed: inner size ${innerS} exceeds length codec max ${lenCap}`)
    }
    return (w: Writer, v: E) => {
      if (lcSized) _grow(w, lcS)
      lc.e(w, innerS)
      _grow(w, innerS)
      inner.e(w, v)
    }
  }

  // Dynamic inner: encode payload past a max-prefix gap, then memmove it tight.
  return (w: Writer, v: E) => {
    const start = w.pos
    w.ensure(maxLen)
    const tmpStart = start + maxLen
    w.pos = tmpStart
    inner.e(w, v)
    const written = w.pos - tmpStart
    if (written > lenCap) {
      throw new RangeError(`framed: payload length ${written} exceeds length codec max ${lenCap}`)
    }
    w.pos = start
    lc.e(w, written)
    const lcBytes = w.pos - start
    if (lcBytes !== maxLen) w.buf.copyWithin(w.pos, tmpStart, tmpStart + written)
    w.pos += written
  }
}

/** Decode and encode if present flag (1 byte set to 0 if missing) */
export const _presence = <N extends string, M, D, E = D>(
  label: N,
  missing: M,
  inner: Codec<D, E>,
): Label<N, Codec<D | M, E | M>> => {
  const c: any = { label }
  const ins = _sz(inner)
  if (ins > 0) {
    c.e = (w: Writer, v: D | E | null) => {
      if (v === missing) return _wu8(w, 0)
      _wPresent(w, ins)
      inner.e(w, v as E)
    }
    c.d = (r: Reader) => {
      r.ensure(1)
      if (ru8(r) === 0) return missing
      r.ensure(ins)
      return inner.d(r)
    }
  } else {
    c.e = (w: Writer, v: D | E | M) => (v === missing ? _wu8(w, 0) : (_wu8(w, 1), inner.e(w, v as E)))
    c.d = (r: Reader) => {
      r.ensure(1)
      return ru8(r) === 0 ? missing : inner.d(r)
    }
  }
  return c
}

export const _decodeSlice =
  <D, E = D>(inner: Codec<D, E>, size: number) =>
  (r: Reader): D => {
    const start = r.pos
    const savedEnd = r.end
    r.end = start + size
    try {
      const v = inner.d(r)
      r.pos = start + size
      return v
    } finally {
      r.end = savedEnd
    }
  }

// ---------------- Strings ----------------
let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())

export const _utf8: Labeled<'utf8'> & Unframed<string, string> = {
  label: 'utf8',
  unbounded: true,
  e: (w, v) => {
    // Fast path: enough room for the worst-case 3×UTF-16-units expansion.
    if (w.pos + v.length * 3 <= w.buf.length) {
      const c = te().encodeInto(v, w.buf.subarray(w.pos))
      w.pos += c.written
      return
    }
    // Slow path: pre-encode to learn the exact size, then grow (or throw via _throwGrow).
    const enc = te().encode(v)
    if (w.pos + enc.length > w.buf.length) w.ensure(enc.length)
    w.buf.set(enc, w.pos)
    w.pos += enc.length
  },
  d: (r) => td().decode(r.buf.subarray(r.pos, r.end)),
}

export const _lpUtf8 = (lc: Codec<number>): Label<'lpUtf8', Codec<string>> => {
  const maxLen = isSized(lc) ? lc.s : 5
  const lenCap = _lenMax(lc)
  return {
    label: 'lpUtf8',
    e: (w, v) => {
      // Worst case 3 bytes/char + max varint length, encoded straight into writer buf
      const max = v.length * 3
      // Reserve length-prefix slot (worst-case 5) + payload
      w.ensure(max + maxLen)
      // Encode payload after a temp gap so we can write the real length once known
      const tmpStart = w.pos + maxLen
      const { written } = te().encodeInto(v, w.buf.subarray(tmpStart))
      if (written > lenCap) {
        throw new RangeError(`utf8: encoded length ${written} exceeds length codec max ${lenCap}`)
      }
      // Emit varint length, then memmove payload tightly behind it
      const startPos = w.pos
      lc.e(w, written)
      const lcBytes = w.pos - startPos
      // If the length prefix is shorter than 5 bytes, slide the payload left
      if (lcBytes !== maxLen) w.buf.copyWithin(w.pos, tmpStart, tmpStart + written)
      w.pos += written
    },
    d: (r) => {
      const n = lc.d(r)
      r.ensure(n)
      const v = td().decode(r.buf.subarray(r.pos, r.pos + n))
      r.pos += n
      return v
    },
  }
}

// ---------------- Sequences ----------------
export const _encList = (len: Codec<number>, item: Codec<any>) => {
  const lenMax = _lenMax(len)
  const lenS = isSized(len) ? (len as Sized<number, number, number>).s : 0
  return (w: Writer, v: any[]) => {
    const n = v.length
    if (n > lenMax) throw new RangeError(`length ${n} out of range [0, ${lenMax}] for length codec`)
    if (lenS) _grow(w, lenS)
    len.e(w, n)
    for (let i = 0; i < n; i++) item.e(w, v[i]!)
  }
}
export const _decList = (len: Codec<number>, item: Codec<any>) => (r: Reader) => {
  const ln = len.d(r)
  r.ensure(ln) // DoS guard: bound ln by remaining bytes (≥1 byte per item; trust mode opts out)
  const out = new Array(ln)
  for (let i = 0; i < ln; i++) out[i] = item.d(r)
  return out
}

export const _encListSized = (len: Codec<number>, item: Sized<any>) => {
  const lenMax = _lenMax(len)
  const lenS = isSized(len) ? (len as Sized<number, number, number>).s : 0
  const itemS = item.s
  return (w: Writer, v: any[]) => {
    const n = v.length
    if (n > lenMax) throw new RangeError(`length ${n} out of range [0, ${lenMax}] for length codec`)
    if (lenS) _grow(w, lenS)
    len.e(w, n)
    _grow(w, n * itemS)
    for (let i = 0; i < n; i++) item.e(w, v[i]!)
  }
}

export const _decListSized = (len: Codec<number>, item: Sized<any>) => (r: Reader) => {
  const ln = len.d(r)
  r.ensure(ln * (item.s || 1)) // tight bound + DoS guard (1 byte floor for zero-byte items)
  const out = new Array(ln)
  for (let i = 0; i < ln; i++) out[i] = item.d(r)
  return out
}
