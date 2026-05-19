import type { Codec, Optional, Decoded, Encodable, Sized, Literal, Constant, Shape } from '../types.js'

export type Compute<T> = { [K in keyof T]: T[K] } & {}

export type RecordCodec = Record<string, Codec<any>>
export type RecordSized = Record<string, Sized<any>>
export type RecordTagged<K extends string> = Record<K, Literal<any>>

/** Type guard: codec carries a `label` and a `shape` descriptor. */
export const isShape = (c: unknown): c is Shape<string, any> =>
  typeof c === 'object' && c !== null && 'label' in (c as any) && 'shape' in (c as any)

export type DecodedRecord<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Decoded<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Optional ? never : K]: Decoded<S[K]>
  }
>

export type EncodableRecord<S> = Compute<
  { -readonly [K in keyof S as S[K] extends Optional ? K : never]?: Encodable<S[K]> } & {
    -readonly [K in keyof S as S[K] extends Optional ? never : K]: Encodable<S[K]>
  }
>

export type ConstantTagged<K extends string> = Shape<string, { [_K in K]: Constant<any> }>
