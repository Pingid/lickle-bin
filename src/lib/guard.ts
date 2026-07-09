import type * as C from '../codecs/index.ts'
import type * as L from '../types.ts'

import type { ShapeKindMap } from './types.ts'

export const shape = (c: unknown): c is ShapeKindMap =>
  typeof c === 'object' && c !== null && 'label' in (c as any) && 'shape' in (c as any)

export const sized = <D, E = D, S extends number = number>(
  c: L.Codec.Type<D, E>,
): c is L.Codec.Size<S> & L.Codec.Type<D, E> => typeof c === 'object' && c !== null && 's' in c

export const valued = (c?: AnyCodec): c is L.Codec.Constant<any> => 'value' in (c as any)

export const literal = (c?: AnyCodec): c is C.literal.Codec<any> => hasLabel('literal', c)

export const constant = (c?: AnyCodec): c is C.constant.Codec<any> => hasLabel('constant', c)

export const lazy = (c?: AnyCodec): c is C.lazy.Codec => hasLabel('lazy', c)

type AnyCodec = L.Codec.Type<any> & { label?: string }
const hasLabel = (lb: string, c?: unknown): c is AnyCodec =>
  typeof c === 'object' && c !== null && (c as any).label === lb
