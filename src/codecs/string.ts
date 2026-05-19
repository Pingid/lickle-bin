import * as L from '../lib/index.js'

/** Raw UTF-8 string codec without a length prefix; decode consumes all remaining bytes in the frame. */
export const rawUtf8 = (): L.Unframed<string> => L._utf8

/** Option carrying a custom length-prefix codec (defaults to `varint`). */
export type LenOpt = { length?: L.Codec<number> }

/**
 * Length-prefixed UTF-8 string codec; defaults to a `varint` length, override via `{ length }`.
 *
 * Specialized over `framed(rawUtf8())` — `_lpUtf8` fuses the worst-case grow with `encodeInto`
 * to avoid the extra capacity check and indirect call that `_utf8.e` adds.
 */
export const utf8 = (p?: LenOpt) => L._lpUtf8(p?.length ?? L._varint)

/** UTF-8 string codec that strips trailing NUL bytes on decode; pair with `sized`/`padded` for C-style fixed slots. */
export const cstr = (): L.Label<'cstr', L.Unframed<string>> => ({
  label: 'cstr',
  unbounded: true,
  e: L._utf8.e,
  d: (r) => L._utf8.d(r).replace(NUL, ''),
})

const NUL = /\0+$/
