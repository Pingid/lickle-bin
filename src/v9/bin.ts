import { Codec, isSized, Reader, Scalar, Sized, Writer } from './types.js'

export const _grow = (w: Writer, n: number) => w.pos + n > w.buf.length && w.grow(n)

export const _wu8 = (w: Writer, v: number) => {
  if (w.pos + 1 > w.buf.length) w.grow(1)
  w.dv.setUint8(w.pos, v)
  w.pos += 1
}

export const ru8 = (r: Reader): number => {
  r.expected(1)
  const v = r.dv.getUint8(r.pos)
  r.pos += 1
  return v
}

// ---------------- Scalars ----------------

export const _bool: Scalar<1, boolean> = {
  s: 1,
  e: (w, v) => _wu8(w, v ? 1 : 0),
  d: (r) => ru8(r) === 1,
}

export const _u8c: Scalar<1> = {
  s: 1,
  e: (w, v) => (w.dv.setUint8(w.pos, v), (w.pos += 1)),
  d: (r) => r.dv.getUint8((r.pos += 1) - 1),
}

export const _i8c: Scalar<1> = {
  s: 1,
  e: (w, v) => (w.dv.setInt8(w.pos, v), (w.pos += 1)),
  d: (r) => r.dv.getInt8((r.pos += 1) - 1),
}

export const _u16Be: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setUint16(w.pos, v, false), (w.pos += 2)),
  d: (r) => r.dv.getUint16((r.pos += 2) - 2, false),
}
export const _u16Le: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setUint16(w.pos, v, true), (w.pos += 2)),
  d: (r) => r.dv.getUint16((r.pos += 2) - 2, true),
}

export const _i16Be: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setInt16(w.pos, v, false), (w.pos += 2)),
  d: (r) => r.dv.getInt16((r.pos += 2) - 2, false),
}
export const _i16Le: Scalar<2> = {
  s: 2,
  e: (w, v) => (w.dv.setInt16(w.pos, v, true), (w.pos += 2)),
  d: (r) => r.dv.getInt16((r.pos += 2) - 2, true),
}

export const _u32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setUint32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getUint32((r.pos += 4) - 4, false),
}
export const _u32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setUint32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getUint32((r.pos += 4) - 4, true),
}

export const _i32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setInt32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getInt32((r.pos += 4) - 4, false),
}
export const _i32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setInt32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getInt32((r.pos += 4) - 4, true),
}

export const _f32Be: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setFloat32(w.pos, v, false), (w.pos += 4)),
  d: (r) => r.dv.getFloat32((r.pos += 4) - 4, false),
}
export const _f32Le: Scalar<4> = {
  s: 4,
  e: (w, v) => (w.dv.setFloat32(w.pos, v, true), (w.pos += 4)),
  d: (r) => r.dv.getFloat32((r.pos += 4) - 4, true),
}

export const _f64Be: Scalar<8> = {
  s: 8,
  e: (w, v) => (w.dv.setFloat64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getFloat64((r.pos += 8) - 8, false),
}
export const _f64Le: Scalar<8> = {
  s: 8,
  e: (w, v) => (w.dv.setFloat64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getFloat64((r.pos += 8) - 8, true),
}

export const _bi64Be: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigInt64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getBigInt64((r.pos += 8) - 8, false),
}
export const _bi64Le: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigInt64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getBigInt64((r.pos += 8) - 8, true),
}

export const _bu64Be: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigUint64(w.pos, v, false), (w.pos += 8)),
  d: (r) => r.dv.getBigUint64((r.pos += 8) - 8, false),
}
export const _bu64Le: Scalar<8, bigint> = {
  s: 8,
  e: (w, v) => (w.dv.setBigUint64(w.pos, v, true), (w.pos += 8)),
  d: (r) => r.dv.getBigUint64((r.pos += 8) - 8, true),
}

export const _varint: Codec<number> = {
  e: (w, v) => {
    const s = v < 0x80 ? 1 : v < 0x4000 ? 2 : v < 0x200000 ? 3 : v < 0x10000000 ? 4 : 5
    w.grow(s)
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
      b = ru8(r)
      v |= (b & 0x7f) << s
      s += 7
    } while (b & 0x80)
    return v >>> 0
  },
}

// ---------------- Bytes ----------------
export const _lpBytes = (lc: Codec<number>): Codec<Uint8Array> => ({
  e: (w, v) => {
    lc.e(w, v.length)
    w.grow(v.length)
    w.buf.set(v, w.pos)
    w.pos += v.length
  },
  d: (r) => {
    const n = lc.d(r)
    r.expected(n)
    const v = r.buf.subarray(r.pos, r.pos + n)
    r.pos += n
    return v
  },
})

export const _sizedBytes = (n: number): Sized<Uint8Array, Uint8Array, number> => ({
  s: n,
  e: (w, v) => (w.buf.set(v, w.pos), (w.pos += n)),
  d: (r) => {
    const v = r.buf.slice(r.pos, r.pos + n)
    r.pos += n
    return v
  },
})

// ---------------- Strings ----------------
let _te: TextEncoder | undefined
let _td: TextDecoder | undefined
const te = () => (_te ??= new TextEncoder())
const td = () => (_td ??= new TextDecoder())

export const _lpUtf8 = (lc: Codec<number>): Codec<string> => {
  const maxLen = isSized(lc) ? lc.s : 5
  return {
    e: (w, v) => {
      // Worst case 3 bytes/char + max varint length, encoded straight into writer buf
      const max = v.length * 3
      // Reserve length-prefix slot (worst-case 5) + payload
      w.grow(max + maxLen)
      // Encode payload after a temp gap so we can write the real length once known
      const tmpStart = w.pos + maxLen
      const { written } = te().encodeInto(v, w.buf.subarray(tmpStart))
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
      r.expected(n)
      const v = td().decode(r.buf.subarray(r.pos, r.pos + n))
      r.pos += n
      return v
    },
  }
}

// TODO: Should throw if if wronge size unless truncate is true
export const _sizedUtf8 = (n: number, truncate?: boolean): Sized<string, string, number> => ({
  s: n,
  e: (w, v) => (w.buf.set(te().encode(v), w.pos), (w.pos += n)),
  d: (r) => {
    const v = td()
      .decode(r.buf.subarray(r.pos, r.pos + n))
      .replace(/\0+$/, '')
    r.pos += n
    return v
  },
})

// export const bytes: {
//   (): Codec<Uint8Array>
//   <const N extends number = number>(p: { sized: N }): Codec<Uint8Array> & Size<N>
//   (p: LenOpt): Codec<Uint8Array>
// } = (p?: { sized?: number } & LenOpt) => {
//   if (typeof p?.sized === 'number') {
//     const n = p.sized
//     const tp: Sized<Uint8Array, Uint8Array, number> = {
//       s: n,
//       e: (w, v) => (w.buf.set(v, w.pos), (w.pos += n)),
//       d: (r) => {
//         const v = r.buf.slice(r.pos, r.pos + n)
//         r.pos += n
//         return v
//       },
//     }
//     return tp as any
//   }
//   return lpBytes(p as LenOpt)
// }
