import { Reader, Writer, Cursor } from './types.js'

/**
 * Efficiently creates a DataView.
 */
export const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)

const at = (c: Cursor, pos: number): Cursor => ({ buf: c.buf, pos, view: c.view })

/** * Creates a fast reader.
 * WARNING: Does not perform bounds checking for performance.
 * JS engines will typically return undefined or throw RangeError if you read past the end,
 * but using `checkedReader` is recommended for untrusted input.
 */
export const reader = (buf: Uint8Array, offset: number = 0): Reader & Cursor => {
  const cursor: Reader & Cursor = {
    buf,
    pos: offset,
    view: dv(buf),
    read<R>(size: number, fn: (view: Cursor) => R) {
      const start = cursor.pos
      cursor.pos += size
      return fn(at(cursor, start))
    },
  }
  return cursor
}

/** * Creates a safe reader that throws descriptive errors if reading out of bounds.
 * Recommended for decoding data from network or disk.
 */
export const checkedReader = (buf: Uint8Array, offset: number = 0): Reader & Cursor => {
  let pos = offset
  const len = buf.byteLength
  const view = dv(buf)

  const ensure = (n: number) => {
    if (pos + n > len) {
      throw new Error(`Unexpected EOF: need ${n} bytes at offset ${pos}, but only ${len - pos} remain`)
    }
  }

  return {
    buf,
    view,
    get pos() {
      return pos
    },
    set pos(n: number) {
      pos = n
    },
    read<R>(size: number, fn: (view: Cursor) => R) {
      ensure(size)
      const start = pos
      pos += size
      return fn({ buf, pos: start, view })
    },
  }
}

/**
 * Creates a writer for assembling binary data.
 * @param size - If provided, allocates a fixed Uint8Array (Fastest). If undefined, uses a dynamic list of chunks (Slower, but flexible).
 */
export const writer = (size?: number): Writer & { flush: () => Uint8Array } => {
  if (typeof size === 'number') {
    const buf = new Uint8Array(size)
    const view = dv(buf)
    let pos = 0
    return {
      write: (bytes, fn) => {
        if (pos + bytes > size) throw new Error('Fixed writer overflow')
        const start = pos
        pos += bytes
        fn({ buf, pos: start, view })
      },
      flush: () => buf,
    }
  }

  const bufs: Uint8Array[] = []
  let totalLen = 0

  return {
    write(bytes, fn) {
      const chunk = new Uint8Array(bytes)
      fn({ buf: chunk, pos: 0, view: dv(chunk) })
      bufs.push(chunk)
      totalLen += bytes
    },
    flush() {
      if (bufs.length === 1) return bufs[0]!
      const out = new Uint8Array(totalLen)
      let offset = 0
      for (const buf of bufs) {
        out.set(buf, offset)
        offset += buf.length
      }
      return out
    },
  }
}
