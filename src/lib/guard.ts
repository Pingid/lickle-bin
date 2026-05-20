import type * as C from '../codecs/index.js'
import type * as L from '../types.js'

import { ShapeKinds } from './types.js'

/** Type guard: codec carries a `label` and a `shape` descriptor. */
export const shape = (c: unknown): c is ShapeKinds =>
  typeof c === 'object' && c !== null && 'label' in (c as any) && 'shape' in (c as any)

export const shapeKind = <K extends ShapeKinds['label']>(kind: K, c: unknown): c is Extract<ShapeKinds, { label: K }> =>
  typeof c === 'object' && c !== null && 'label' in (c as any) && (c as any).label === kind

export const sized = <D, E = D, S extends number = number>(c: L.Codec<D, E>): c is L.Size<S> & L.Codec<D, E> => 's' in c

export const valued = (c?: AnyCodec): c is L.Constant<any> => 'value' in (c as any)

export const literal = (c?: AnyCodec): c is C.LiteralCodec<any> => hasLabel('literal', c)
export const constant = (c?: AnyCodec): c is C.ConstantCodec<any> => hasLabel('constant', c)
export const struct = (c?: AnyCodec): c is C.StructCodec<any> => hasLabel('struct', c)
export const list = (c?: AnyCodec): c is C.ListCodec<any> => hasLabel('list', c)
export const array = (c?: AnyCodec): c is C.ArrayCodec<any> => hasLabel('array', c)
export const tuple = (c?: AnyCodec): c is C.TupleCodec<any> => hasLabel('tuple', c)
export const map = (c?: AnyCodec): c is C.MapCodec<any> => hasLabel('map', c)
export const set = (c?: AnyCodec): c is C.SetCodec<any> => hasLabel('set', c)
export const lazy = (c?: AnyCodec): c is C.LazyCodec => hasLabel('lazy', c)
export const unionKeyed = (c?: AnyCodec): c is C.UnionKeyedCodec<any> => hasLabel('union-keyed', c)
export const unionTagged = (c?: AnyCodec): c is C.UnionTaggedCodec<string, any> => hasLabel('union-tagged', c)
export const padded = (c?: AnyCodec): c is C.PaddedCodec<any> => hasLabel('padded', c)
export const framed = (c?: AnyCodec): c is C.FramedCodec<any> => hasLabel('framed', c)

type AnyCodec = L.Codec<any> & { label?: string }
const hasLabel = (lb: string, c?: unknown): c is AnyCodec =>
  typeof c === 'object' && c !== null && (c as any).label === lb
