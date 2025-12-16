import { Target } from './types.js'

export const genericUtf8Length = (str: string) => {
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

export const resolveTarget = (userTarget?: Target): Target => {
  if (userTarget) return userTarget
  return typeof Buffer !== 'undefined' ? 'node' : 'web'
}
