/**
 * Codec debugging utilities for inspecting byte layouts.
 *
 * - `describe(codec)`         static byte-layout summary from the codec alone.
 * - `annotate(codec, bytes)`  per-region table showing what each byte means.
 * - `inspect(codec, value)`   `encode` + `annotate` in one call.
 * - `layout(codec, bytes)`    structured `LayoutNode` tree for programmatic use.
 * - `slots(codec, bytes)`     flat leaf list (the table backing `annotate`).
 */
import { Codec, Reader } from './types.js'
import { encode, reader } from './rw.js'
import * as L from './lib/index.js'

/** Static byte-layout summary from `codec` alone (no value, no bytes). */
export const describe = (codec: Codec<any>): string => {
  const out: string[] = []
  describeNode(codec, '', out, [])
  return out.join('\n')
}

/** Decode `bytes` through `codec` and pretty-print the per-region table. */
export const annotate = <T>(codec: Codec<T>, bytes: Uint8Array): string => {
  const all = slots(codec, bytes)
  const rows: string[][] = [['offset', 'size', 'hex', 'path', 'type', 'value']]
  for (const s of all) {
    rows.push([
      hexOffset(s.offset),
      String(s.size),
      formatHex(bytes, s.offset, s.size),
      formatPath(s.path) || '·',
      s.type,
      formatValue(s.value),
    ])
  }
  const last = all[all.length - 1]
  const consumed = last ? last.offset + last.size : 0
  const trailer =
    `\n\n${all.length} region${all.length === 1 ? '' : 's'}, ${consumed}/${bytes.length} byte${bytes.length === 1 ? '' : 's'}` +
    (consumed < bytes.length ? ` (${bytes.length - consumed} unconsumed)` : '')
  return formatTable(rows) + trailer
}

/** Encode `value` with `codec`, then annotate the resulting bytes. */
export const inspect = <T>(codec: Codec<T>, value: T): string => annotate(codec, encode(codec, value))

/** Decode `bytes` through `codec`, returning the hierarchical layout tree. */
export const layout = <T>(codec: Codec<T>, bytes: Uint8Array): LayoutNode => {
  const r = reader(bytes)
  const root: LayoutNode[] = []
  walkBytes(codec, r, [], root)
  return root[0]!
}

/** Flat leaf-region list: same data as `layout` but with composites elided. */
export const slots = <T>(codec: Codec<T>, bytes: Uint8Array): Slot[] => flatten(layout(codec, bytes))

// ---------------- Types ----------------

/** A single byte region: a slice of the buffer that maps to one decoded value. */
export type Slot = {
  /** Path from the root codec, e.g. `['user', 'scores', 0]`. */
  path: (string | number)[]
  /** Byte offset within the input buffer. */
  offset: number
  /** Number of bytes consumed. */
  size: number
  /** Decoded value (`undefined` for padding / unused bytes). */
  value: unknown
  /** Codec `label` (e.g. `'u8'`, `'lpUtf8'`, `'struct'`). */
  type: string
}

/** Slot augmented with `children` for composite codecs; leaves omit `children`. */
export type LayoutNode = Slot & { children?: LayoutNode[] }

// ---------------- Naming ----------------

const sizeLabel = (c: L.Codec<any>): string => {
  if (c === L._varint) return '1–5 bytes'
  if (L.isSized(c)) return `${c.s} byte${c.s === 1 ? '' : 's'}`
  return 'dynamic'
}

const label = (c?: L.Codec<any>): string | undefined => (c as unknown as L.Labeled<string>)?.label

const codecLabel = (c: L.Codec<any>): string => {
  const lab = label(c)
  if (lab === 'literal' && 'value' in (c as any)) {
    return `literal(${formatValue((c as any).value)})`
  }
  return lab ?? '<unlabeled>'
}

/** First literal-tagged field of a struct variant — names the path segment for `tagged`. */
const variantTag = (variant: L.Codec<any>): string | number | undefined => {
  if (label(variant) !== 'struct') return undefined
  for (const v of Object.values((variant as any).shape as Record<string, L.Codec<any>>)) {
    if ((label(v) === 'literal' || label(v) === 'constant') && 'value' in (v as any)) return (v as any).value
  }
  return undefined
}

/** Static byte size of the first tag-shaped (literal/constant) field on a struct variant. */
const firstTagFieldSize = (variant: L.Codec<any>): number => {
  if (label(variant) !== 'struct') return 0
  for (const v of Object.values((variant as any).shape as Record<string, L.Codec<any>>)) {
    if ((label(v) === 'literal' || label(v) === 'constant') && 'value' in (v as any)) return (v as any).s ?? 0
  }
  return 0
}

// Labels we know how to descend into. Everything else (sized, cstr, optional,
// nullable, typed, union, scalars, varint, utf8, lpUtf8, literal) is a leaf —
// either it doesn't expose its inner via `shape` (sized, optional, ...) or it
// has no inner to descend into. `lazy` is transparent so it's handled separately.
const COMPOSITES = new Set<L.ShapeKinds['label']>([
  'struct',
  'tuple',
  'array',
  'list',
  'set',
  'map',
  'framed',
  'padded',
  'overlay-keyed',
  'overlay-tagged',
])

// ---------------- Byte walker ----------------

const PADDING = '<padding>'
const UNUSED = '<unused>'

// Walks `c` against `r`, appending one `LayoutNode` per visited codec to `out`.
// Leaves push a flat slot. Composites push a node with their own `children`
// array populated by the recursive descent. `lazy` is transparent.
const walkBytes = (c: L.Codec<any>, r: Reader, path: (string | number)[], out: LayoutNode[]): unknown => {
  const start = r.pos
  const lab = label(c)

  // Transparent wrapper — emit nothing, pass through.
  if (lab === 'lazy') return walkBytes((c as any).shape.inner, r, path, out)

  // Leaf (label not in the composite set, or unlabeled).
  if (!lab || !COMPOSITES.has(lab as L.ShapeKinds['label'])) {
    const value = c.d(r)
    out.push({ path, offset: start, size: r.pos - start, value, type: codecLabel(c) })
    return value
  }

  const cc = c as any as L.CompositCodec
  const node: LayoutNode = { path, offset: start, size: 0, value: undefined, type: lab, children: [] }
  const kids = node.children!

  switch (cc.label) {
    case 'struct': {
      const o: any = {}
      for (const [k, child] of Object.entries(cc.shape)) {
        o[k] = walkBytes(child, r, [...path, k], kids)
      }
      node.value = o
      break
    }
    case 'tuple': {
      const sh = cc.shape
      const o: any[] = new Array(sh.length)
      for (let i = 0; i < sh.length; i++) o[i] = walkBytes(sh[i]!, r, [...path, i], kids)
      node.value = o
      break
    }
    case 'array': {
      const { item, size } = cc.shape
      const o: any[] = new Array(size)
      for (let i = 0; i < size; i++) o[i] = walkBytes(item, r, [...path, i], kids)
      node.value = o
      break
    }
    case 'list': {
      const { item, len } = cc.shape
      const n = walkBytes(len, r, [...path, 'length'], kids) as number
      const o: any[] = new Array(n)
      for (let i = 0; i < n; i++) o[i] = walkBytes(item, r, [...path, i], kids)
      node.value = o
      break
    }
    case 'set': {
      const s = new Set()
      let i = 0
      while (r.pos < r.end) s.add(walkBytes(cc.shape.item, r, [...path, i++], kids))
      node.value = s
      break
    }
    case 'map': {
      const { key, value } = cc.shape
      const m = new Map()
      let i = 0
      while (r.pos < r.end) {
        const k = walkBytes(key, r, [...path, i, 'key'], kids)
        const v = walkBytes(value, r, [...path, i, 'value'], kids)
        m.set(k, v)
        i++
      }
      node.value = m
      break
    }
    case 'framed': {
      const { inner, lc } = cc.shape
      const n = walkBytes(lc, r, [...path, 'length'], kids) as number
      const savedEnd = r.end
      const frameEnd = r.pos + n
      r.end = frameEnd
      try {
        node.value = walkBytes(inner, r, path, kids)
        if (r.pos < frameEnd) {
          kids.push({
            path: [...path, UNUSED],
            offset: r.pos,
            size: frameEnd - r.pos,
            value: undefined,
            type: 'unused',
          })
          r.pos = frameEnd
        }
      } finally {
        r.end = savedEnd
      }
      break
    }
    case 'padded': {
      const inner = cc.shape.inner
      const slot = cc.s as number
      const savedEnd = r.end
      r.end = start + slot
      try {
        node.value = walkBytes(inner, r, path, kids)
        if (r.pos < start + slot) {
          kids.push({
            path: [...path, PADDING],
            offset: r.pos,
            size: start + slot - r.pos,
            value: undefined,
            type: 'padding',
          })
          r.pos = start + slot
        }
      } finally {
        r.end = savedEnd
      }
      break
    }
    case 'overlay-keyed': {
      const { variants, tag } = cc.shape as { variants: Record<string, L.Codec<any>>; tag: L.Codec<number> }
      const keys = Object.keys(variants)
      const sized = L.isSized(cc as any)
      const slot = sized ? (cc as any).s : 0
      const tagIdx = walkBytes(tag, r, [...path, 'tag'], kids) as number
      if (tagIdx >= keys.length) {
        throw new RangeError(`overlay: tag index ${tagIdx} out of bounds [0, ${keys.length})`)
      }
      const k = keys[tagIdx]!
      const v = walkBytes(variants[k]!, r, [...path, k], kids)
      if (sized && r.pos < start + slot) {
        kids.push({
          path: [...path, PADDING],
          offset: r.pos,
          size: start + slot - r.pos,
          value: undefined,
          type: 'padding',
        })
        r.pos = start + slot
      }
      node.value = { [k]: v }
      break
    }
    case 'overlay-tagged': {
      const { variants, tag } = cc.shape as unknown as { variants: L.Codec<any>[]; tag: L.Codec<any> }
      const sized = L.isSized(cc as any)
      const slot = sized ? (cc as any).s : 0
      // Wire format depends on the variants' tag field size.
      //   literal tag (s=0): a separate index byte is written, walk it as a slot.
      //   constant tag (s>0): the variant struct emits the tag itself — peek to find the variant.
      const firstTagS = firstTagFieldSize(variants[0]!)
      let idx: number
      if (firstTagS === 0) {
        idx = walkBytes(tag, r, [...path, 'tag'], kids) as number
      } else {
        const peek = r.pos
        const v = tag.d(r)
        r.pos = peek
        idx = variants.findIndex((va: any) => Object.values(va.shape).some((l: any) => l?.value === v))
      }
      const variant = variants[idx]
      if (!variant) throw new RangeError(`overlay: tag ${idx} out of bounds [0, ${variants.length})`)
      const seg = variantTag(variant) ?? idx
      const v = walkBytes(variant, r, [...path, seg], kids)
      if (sized && r.pos < start + slot) {
        kids.push({
          path: [...path, PADDING],
          offset: r.pos,
          size: start + slot - r.pos,
          value: undefined,
          type: 'padding',
        })
        r.pos = start + slot
      }
      node.value = v
      break
    }
  }

  node.size = r.pos - start
  out.push(node)
  return node.value
}

// ---------------- Internals ----------------
const flatten = (n: LayoutNode, out: Slot[] = []): Slot[] => {
  if (!n.children || n.children.length === 0) out.push(n)
  else for (const c of n.children) flatten(c, out)
  return out
}

// `stack[i]` is true when level i is the last sibling at that depth — used to
// pick │/├/└ glyphs.
const describeNode = (c: L.Codec<any>, name: string, out: string[], stack: boolean[]) => {
  const indent = stack
    .slice(0, -1)
    .map((last) => (last ? '   ' : '│  '))
    .join('')
  const branch = stack.length === 0 ? '' : stack[stack.length - 1] ? '└─ ' : '├─ '
  out.push(`${indent}${branch}${name ? `${name}: ` : ''}${codecLabel(c)} (${sizeLabel(c)})`)

  const lab = label(c)
  if (!lab) return

  const cc = c as any
  const children: [string, L.Codec<any>][] = []

  switch (lab) {
    case 'struct':
      for (const [k, v] of Object.entries(cc.shape)) children.push([k, v as L.Codec<any>])
      break
    case 'tuple':
      ;(cc.shape as L.Codec<any>[]).forEach((v, i) => children.push([`[${i}]`, v]))
      break
    case 'array':
      children.push([`× ${cc.shape.size}`, cc.shape.item])
      break
    case 'list':
      children.push(['length', cc.shape.len])
      children.push(['items × N', cc.shape.item])
      break
    case 'set':
      children.push(['items × N', cc.shape.item])
      break
    case 'map':
      children.push(['key', cc.shape.key])
      children.push(['value', cc.shape.value])
      break
    case 'lazy':
      children.push(['<lazy>', cc.shape.inner])
      break
    case 'framed':
      children.push(['length', cc.shape.lc])
      children.push(['inner', cc.shape.inner])
      break
    case 'padded':
      children.push(['inner', cc.shape.inner])
      break
    case 'overlay-keyed': {
      const { variants, tag } = cc.shape as { variants: Record<string, L.Codec<any>>; tag: L.Codec<number> }
      children.push(['tag', tag])
      for (const [k, v] of Object.entries(variants)) children.push([`'${k}'`, v])
      break
    }
    case 'overlay-tagged': {
      const { variants, tag } = cc.shape as unknown as { variants: L.Codec<any>[]; tag: L.Codec<any> }
      children.push(['tag', tag])
      variants.forEach((v, i) => {
        const tv = variantTag(v)
        children.push([`variant ${tv !== undefined ? JSON.stringify(tv) : `#${i}`}`, v])
      })
      break
    }
    default:
      return // Leaf-ish labels: sized, cstr, optional, nullable, typed, union, scalars, varint, utf8, ...
  }

  children.forEach(([n, child], i) => {
    describeNode(child, n, out, [...stack, i === children.length - 1])
  })
}

// ---------------- Formatting ----------------
const hexOffset = (n: number): string => `0x${n.toString(16).padStart(4, '0')}`

const formatHex = (bytes: Uint8Array, offset: number, size: number, max = 12): string => {
  const end = Math.min(offset + size, offset + max, bytes.length)
  let s = ''
  for (let i = offset; i < end; i++) {
    if (s) s += ' '
    s += bytes[i]!.toString(16).padStart(2, '0')
  }
  if (size > max) s += ' …'
  return s
}

const formatPath = (path: (string | number)[]): string => {
  let s = ''
  for (let i = 0; i < path.length; i++) {
    const seg = path[i]!
    if (typeof seg === 'number') s += `[${seg}]`
    else s += i === 0 ? seg : `.${seg}`
  }
  return s
}

const formatValue = (v: unknown): string => {
  if (v === undefined) return '—'
  if (v === null) return 'null'
  if (typeof v === 'string') {
    const j = JSON.stringify(v)
    return j.length > 40 ? j.slice(0, 39) + '…"' : j
  }
  if (typeof v === 'bigint') return `${v}n`
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Uint8Array) return `Uint8Array(${v.length})`
  if (v instanceof Map) return `Map(${v.size})`
  if (v instanceof Set) return `Set(${v.size})`
  if (Array.isArray(v)) return `Array(${v.length})`
  return `<${(v as any)?.constructor?.name ?? 'object'}>`
}

const formatTable = (rows: string[][]): string => {
  const cols = rows[0]!.length
  const widths = new Array(cols).fill(0)
  for (const row of rows) for (let i = 0; i < cols; i++) widths[i] = Math.max(widths[i]!, row[i]!.length)
  const lines: string[] = []
  for (let r = 0; r < rows.length; r++) {
    lines.push(rows[r]!.map((cell, i) => cell.padEnd(widths[i]!)).join('  '))
    if (r === 0) lines.push(widths.map((w) => '─'.repeat(w)).join('  '))
  }
  return lines.join('\n')
}
