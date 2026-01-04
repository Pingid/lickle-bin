import {
  isFixedSize,
  Codec,
  FixedSize,
  Reader,
  RuntimeCursor,
  Writer,
  JitReader,
  JitWriter,
  Sizer,
  JitSizer,
} from '../../types.js'
import { ctx } from '../../error.js'
import { stmt, let_, withDebug } from '../../jit/index.js'

type StructShape = Record<string, Codec<any>>
type InferStruct<S extends StructShape> = { [K in keyof S]: S[K] extends Codec<infer U> ? U : never }
type Prettify<T> = { [K in keyof T]: T[K] } & {}

export type FixedSizeStruct<S extends StructShape> = FixedSize<Prettify<InferStruct<S>>> & { shape: S }
export type Struct<S extends StructShape> = Codec<Prettify<InferStruct<S>>> & { shape: S }

type FieldDecoder = { key: string; decode: (c: RuntimeCursor) => any }

const computeFixedSize = (s: StructShape, keys: string[]) => {
  let isFixed = true
  let size = 0
  for (const key of keys) {
    if (isFixed && isFixedSize(s[key]!)) {
      size += s[key]!.size
    } else isFixed = false
  }
  return { isFixed, size }
}

export const struct_web_sizer =
  <S extends StructShape>(s: S): Sizer<Prettify<InferStruct<S>>, RuntimeCursor> =>
  (o) => {
    const keys = Object.keys(s)
    const { isFixed, size } = computeFixedSize(s, keys)

    if (isFixed) return () => size

    const sizers = keys.map((key) => {
      const field = s[key]!
      return field.s ? field.s(o) : null
    })

    return (c, val) => {
      let sum = 0
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        const field = s[key]!
        if (isFixedSize(field)) sum += field.size
        else sum += sizers[i]!(c, (val as any)[key])
      }
      return sum
    }
  }

export const struct_web_jit_sizer =
  <S extends StructShape>(s: S): JitSizer =>
  (o) => {
    const keys = Object.keys(s)
    const { isFixed, size } = computeFixedSize(s, keys)

    if (isFixed) {
      return function* () {
        return `${size}`
      }
    }

    const sizers = keys.map((key) => {
      const field = s[key]!
      return field.js ? field.js(o) : null
    })

    return function* (c, val) {
      const sum = yield* let_('sum', '0')
      let fixed = 0
      let variable: string[] = []
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        const field = s[key]!
        if (isFixedSize(field)) {
          fixed += field.size
        } else {
          const fieldSize = yield* sizers[i]!(c, `${val}[${JSON.stringify(key)}]`)
          variable.push(fieldSize)
        }
      }
      const all = [...variable, fixed]
      if (variable.length || fixed) yield* stmt`${sum} += (${all.join(' + ')})`
      return sum
    }
  }

export const struct_web_reader =
  <S extends StructShape>(s: S): Reader<Prettify<InferStruct<S>>, RuntimeCursor> =>
  (o) => {
    const keys = Object.keys(s)
    const readers = keys.map((key) => s[key]!.wr!(o))
    if (o.debug) {
      return (c: RuntimeCursor) => {
        const res: any = {}
        for (let i = 0; i < keys.length; i++) {
          res[keys[i]!] = ctx(keys[i]!, () => readers[i]!(c))
        }
        return res
      }
    }
    return optimizedRead(keys.map((key, i) => ({ key, decode: readers[i]! })))
  }

export const struct_web_writer =
  <S extends StructShape>(s: S): Writer<Prettify<InferStruct<S>>, RuntimeCursor> =>
  (o) => {
    const keys = Object.keys(s)
    const writers = keys.map((key) => s[key]!.ww!(o))
    return (c: RuntimeCursor, val: any) => {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        if (o.debug) ctx(key, () => writers[i]!(c, val[key]))
        else writers[i]!(c, val[key])
      }
    }
  }

export const struct_web_jit_reader =
  <S extends StructShape>(s: S): JitReader =>
  (o) => {
    const keys = Object.keys(s)
    const readers = keys.map((key) => s[key]!.jwr!(o))
    return function* (c) {
      const values: Record<string, string> = {}
      for (let i = 0; i < keys.length; i++) {
        yield* withDebug(o, keys[i]!, function* () {
          values[keys[i]!] = yield* readers[i]!(c)
        })
      }
      const literal = `{ ${Object.entries(values)
        .map(([k, v]) => `${JSON.stringify(k)}: ${v}`)
        .join(', ')} }`
      return literal
    }
  }

export const struct_web_jit_writer =
  <S extends StructShape>(s: S): JitWriter =>
  (o) => {
    const keys = Object.keys(s)
    const writers = keys.map((key) => s[key]!.jww!(o))
    return function* (c, val) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        const writer = writers[i]!
        yield* withDebug(o, key, function* () {
          yield* writer(c, `${val}[${JSON.stringify(key)}]`)
        })
      }
    }
  }

export const struct_node_sizer = struct_web_sizer
export const struct_node_jit_sizer = struct_web_jit_sizer

export const struct_node_reader =
  <S extends StructShape>(s: S): Reader<Prettify<InferStruct<S>>, RuntimeCursor> =>
  (o) => {
    const keys = Object.keys(s)
    const readers = keys.map((key) => s[key]!.nr!(o))
    if (o.debug) {
      return (c: RuntimeCursor) => {
        const res: any = {}
        for (let i = 0; i < keys.length; i++) {
          res[keys[i]!] = ctx(keys[i]!, () => readers[i]!(c))
        }
        return res
      }
    }
    return optimizedRead(keys.map((key, i) => ({ key, decode: readers[i]! })))
  }

export const struct_node_writer =
  <S extends StructShape>(s: S): Writer<Prettify<InferStruct<S>>, RuntimeCursor> =>
  (o) => {
    const keys = Object.keys(s)
    const writers = keys.map((key) => s[key]!.nw!(o))
    return (c: RuntimeCursor, val: any) => {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        if (o.debug) ctx(key, () => writers[i]!(c, val[key]))
        else writers[i]!(c, val[key])
      }
    }
  }

export const struct_node_jit_reader =
  <S extends StructShape>(s: S): JitReader =>
  (o) => {
    const keys = Object.keys(s)
    const readers = keys.map((key) => s[key]!.jnr!(o))
    return function* (c) {
      const values: Record<string, string> = {}
      for (let i = 0; i < keys.length; i++) {
        yield* withDebug(o, keys[i]!, function* () {
          values[keys[i]!] = yield* readers[i]!(c)
        })
      }
      const literal = `{ ${Object.entries(values)
        .map(([k, v]) => `${JSON.stringify(k)}: ${v}`)
        .join(', ')} }`
      return literal
    }
  }

export const struct_node_jit_writer =
  <S extends StructShape>(s: S): JitWriter =>
  (o) => {
    const keys = Object.keys(s)
    const writers = keys.map((key) => s[key]!.jnw!(o))
    return function* (c, val) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        const writer = writers[i]!
        yield* withDebug(o, key, function* () {
          yield* writer(c, `${val}[${JSON.stringify(key)}]`)
        })
      }
    }
  }

const optimizedRead = (fields: FieldDecoder[]) => {
  const len = fields.length

  if (len === 1) {
    const f0 = fields[0]!
    return (c: RuntimeCursor) => ({ [f0.key]: f0.decode(c) })
  }

  if (len === 2) {
    const [f0, f1] = fields
    return (c: RuntimeCursor) => ({ [f0!.key]: f0!.decode(c), [f1!.key]: f1!.decode(c) })
  }

  if (len === 3) {
    const [f0, f1, f2] = fields
    return (c: RuntimeCursor) => ({
      [f0!.key]: f0!.decode(c),
      [f1!.key]: f1!.decode(c),
      [f2!.key]: f2!.decode(c),
    })
  }

  if (len === 4) {
    const [f0, f1, f2, f3] = fields
    return (c: RuntimeCursor) => ({
      [f0!.key]: f0!.decode(c),
      [f1!.key]: f1!.decode(c),
      [f2!.key]: f2!.decode(c),
      [f3!.key]: f3!.decode(c),
    })
  }

  if (len === 5) {
    const [f0, f1, f2, f3, f4] = fields
    return (c: RuntimeCursor) => ({
      [f0!.key]: f0!.decode(c),
      [f1!.key]: f1!.decode(c),
      [f2!.key]: f2!.decode(c),
      [f3!.key]: f3!.decode(c),
      [f4!.key]: f4!.decode(c),
    })
  }

  if (len === 6) {
    const [f0, f1, f2, f3, f4, f5] = fields
    return (c: RuntimeCursor) => ({
      [f0!.key]: f0!.decode(c),
      [f1!.key]: f1!.decode(c),
      [f2!.key]: f2!.decode(c),
      [f3!.key]: f3!.decode(c),
      [f4!.key]: f4!.decode(c),
      [f5!.key]: f5!.decode(c),
    })
  }

  if (len === 7) {
    const [f0, f1, f2, f3, f4, f5, f6] = fields
    return (c: RuntimeCursor) => ({
      [f0!.key]: f0!.decode(c),
      [f1!.key]: f1!.decode(c),
      [f2!.key]: f2!.decode(c),
      [f3!.key]: f3!.decode(c),
      [f4!.key]: f4!.decode(c),
      [f5!.key]: f5!.decode(c),
      [f6!.key]: f6!.decode(c),
    })
  }

  if (len === 8) {
    const [f0, f1, f2, f3, f4, f5, f6, f7] = fields
    return (c: RuntimeCursor) => ({
      [f0!.key]: f0!.decode(c),
      [f1!.key]: f1!.decode(c),
      [f2!.key]: f2!.decode(c),
      [f3!.key]: f3!.decode(c),
      [f4!.key]: f4!.decode(c),
      [f5!.key]: f5!.decode(c),
      [f6!.key]: f6!.decode(c),
      [f7!.key]: f7!.decode(c),
    })
  }

  return (c: RuntimeCursor) => {
    const res: any = {}
    for (let i = 0; i < len; i++) {
      res[fields[i]!.key] = fields[i]!.decode(c)
    }
    return res
  }
}
