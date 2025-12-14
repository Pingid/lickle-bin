const genericUtf8Length = (str: string) => {
  let len = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code < 0x80) len += 1
    else if (code < 0x800) len += 2
    else if (code < 0xd800 || code >= 0xe000) len += 3
    else {
      i++
      len += 4
    }
  }
  return len
}

export const utf8Length =
  typeof Buffer !== 'undefined' ? (str: string) => Buffer.byteLength(str, 'utf-8') : genericUtf8Length
