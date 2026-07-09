import { transform, framed } from './wrap.ts'
import * as typed from './typed/index.ts'
import * as L from '../lib/index.ts'

/** Length-prefixed byte slice */
export const bytes = (p?: L.LenOpt): framed.Codec<InstanceType<Uint8ArrayConstructor>> =>
  framed(typed.array(Uint8Array), p)

/** Raw UTF-8 string codec without a length prefix; decode consumes all remaining bytes in the frame. */
export const rawUtf8 = (): L.Codec.Unframed<string> => L._utf8

/**
 * Length-prefixed UTF-8 string codec; defaults to a `varint` length, override via `{ length }`.
 *
 * Specialized over `framed(rawUtf8())` — `_lpUtf8` fuses the worst-case grow with `encodeInto`
 * to avoid the extra capacity check and indirect call that `_utf8.e` adds.
 */
export const utf8 = (p?: L.LenOpt): L.Codec.Label<'lpUtf8', L.Codec.Type<string>> =>
  L._lpUtf8(p?.length ?? L._varint)

/** UTF-8 string codec that strips trailing NUL bytes on decode; pair with `sized`/`padded` for C-style fixed slots. */
export const cstr = (): L.Codec.Label<'cstr', L.Codec.Unframed<string>> => ({
  label: 'cstr',
  unbounded: true,
  e: L._utf8.e,
  d: (r) => L._utf8.d(r).replace(NUL, ''),
})

const NUL = /\0+$/

export const rawUtf16 = (): transform.Codec<string, string, L.Codec.Unframed<InstanceType<Uint16ArrayConstructor>>> &
  L.Codec.NoBounds =>
  transform(
    typed.array(Uint16Array),
    (arr) => String.fromCharCode(...arr),
    (str) => {
      const arr = new Uint16Array(str.length)
      for (let i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i)
      return arr
    },
  )

export const utf16 = (p?: L.LenOpt): transform.Codec<string, string, L.Codec.Type<InstanceType<Uint16ArrayConstructor>>> =>
  transform(
    framed(typed.array(Uint16Array), p),
    (arr) => String.fromCharCode(...arr),
    (str) => {
      const arr = new Uint16Array(str.length)
      for (let i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i)
      return arr
    },
  )
