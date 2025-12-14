const genericUtf8Length = (str: string) => {
  let len = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code < 0x80) len += 1
    else if (code < 0x800) len += 2
    else if (code < 0xd800 || code >= 0xe000) len += 3
    else {
      if (i + 1 < str.length) {
        const next = str.charCodeAt(i + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          i++
          len += 4
          continue
        }
      }
      len += 3
    }
  }
  return len
}

export const utf8Length =
  typeof Buffer !== 'undefined' ? (str: string) => Buffer.byteLength(str, 'utf-8') : genericUtf8Length

export const varintLength = (v: number): number => {
  if (v < 128) return 1
  if (v < 16384) return 2
  if (v < 2097152) return 3
  if (v < 268435456) return 4
  if (v < 34359738368) return 5
  if (v < 4398046511104) return 6
  if (v < 562949953421312) return 7
  if (v < 72057594037927936) return 8
  return 9
}
