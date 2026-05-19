/** Internal helpers, trying to avoid clutter in the main export */
export * from './types.js'
export * from './codec.js'

// Convenience exports for the main package types.
export type * from '../codec.js'
export * from '../types.js'

// ---------------- Helpers ----------------
import type { ShapeKinds } from '../codec.js'
export const isShape = (c: object): c is ShapeKinds => 'label' in c
