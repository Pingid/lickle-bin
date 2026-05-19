// // /**
// //  * Codec debugging utilities for inspecting byte layouts.
// //  *
// //  * - `describe(codec)`         static byte-layout summary from the codec alone.
// //  * - `annotate(codec, bytes)`  per-region table showing what each byte means.
// //  * - `inspect(codec, value)`   `encode` + `annotate` in one call.
// //  * - `layout(codec, bytes)`    structured `LayoutNode` tree for programmatic use.
// //  * - `slots(codec, bytes)`     flat leaf list (the table backing `annotate`).
// //  */
// // import { Codec, Reader } from './types.js'
// // import { encode, reader } from './rw.js'
// import * as L from './lib/index.js'

// // ---------------- Naming ----------------
// const sizeLabel = (c: L.Codec<any>): string => {
//   if (c === L._varint) return '1–5'
//   if (L.isSized(c)) return `${c.s}`
//   return 'dynamic'
// }
// const label = (c?: L.Codec<any>): string | undefined => (c as unknown as L.Labeled<string>)?.label

// // ---------------- Traversal ----------------
// export const walk = <S>(c: L.Codec<any>, state: S, fn: (s: WalkState<S>) => void): S => {
//   const s: WalkState<S> = { codec: c, path: [], state, stop: false }
//   walkinner(s, fn)
//   return s.state
// }

// type WalkState<S = null> = { codec: L.Codec<any>; path: (string | number)[]; state: S; stop: boolean }
// const walkinner = <S>(s: WalkState<S>, fn: (s: WalkState<S>) => void): WalkState<S> => {
//   fn(s)
//   if (s.stop) return s
//   if (!L.isShape(s.codec)) return s

//   const cc = s.codec
//   switch (cc.label) {
//     case 'struct':
//       for (const [k, v] of Object.entries(cc.shape)) {
//         withCodec(fn, s, v, k)
//         if (s.stop) return s
//       }
//       return s
//     case 'tuple':
//       for (const [i, v] of Object.entries(cc.shape)) {
//         withCodec(fn, s, v, i)
//         if (s.stop) return s
//       }
//       return s
//     case 'array':
//       withCodec(fn, s, cc.shape.item)
//       return s
//     case 'list':
//       withCodec(fn, s, cc.shape.item)
//       return s
//     case 'set':
//       withCodec(fn, s, cc.shape.item)
//       return s
//     case 'map':
//       withCodec(fn, s, cc.shape.key)
//       withCodec(fn, s, cc.shape.value)
//       return s
//     case 'lazy':
//       withCodec(fn, s, cc.shape.inner)
//       return s
//     case 'framed':
//       withCodec(fn, s, cc.shape.inner)
//       return s
//     case 'padded':
//       withCodec(fn, s, cc.shape.inner)
//       return s
//     case 'overlay':
//       for (const [k, v] of Object.entries(cc.shape.shape)) {
//         withCodec(fn, s, v, k)
//         if (s.stop) return s
//       }
//       return s
//     case 'tagged':
//       for (const [i, v] of Object.entries(cc.shape.shape)) {
//         withCodec(fn, s, v as unknown as L.Codec<any>, i)
//         if (s.stop) return s
//       }
//       return s
//   }
// }

// const withCodec = (cb: (s: WalkState<any>) => void, s: WalkState<any>, c: L.Codec<any>, seq?: string | number) => {
//   let prevc = s.codec
//   if (seq !== undefined) s.path.push(seq)
//   s.codec = c
//   walkinner(s, cb)
//   s.codec = prevc
//   if (seq !== undefined) s.path.pop()
//   return s
// }
