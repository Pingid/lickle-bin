import { Gen, WithScope, indent, emit, unique, ref } from './lib.js'
import { ctx, ErrorCode, fail } from '../error.js'
import { JitCursor } from '../types.js'

export function* forIndex<C extends WithScope>(len: number | string, inner: (i: string) => Gen<C, void>): Gen<C, void> {
  const i = yield* unique('i')
  yield* emit(`for (let ${i} = 0; ${i} < ${len}; ${i}++) {`)
  yield* indent(inner(i))
  yield* emit('}')
}

export function* stmt<C extends WithScope>(template: TemplateStringsArray, ...substitutions: any[]): Gen<C, void> {
  let code = template[0]!
  for (let i = 0; i < substitutions.length; i++) {
    code += String(substitutions[i]) + (template[i + 1] ?? '')
  }
  code = code.trim()
  if (code.endsWith(';') || code.endsWith('{') || code.endsWith('}')) yield* emit(code)
  else yield* emit(code + ';')
}

/** Wraps logic in an if block */
export function* if_<C extends WithScope>(condition: string, inner: () => Gen<C, void>): Gen<C, void> {
  yield* emit(`if (${condition}) {`)
  yield* indent(inner())
  yield* emit(`}`)
}

/** Wraps logic in an else block */
export function* else_if<C extends WithScope>(condition: string, inner: () => Gen<C, void>): Gen<C, void> {
  yield* emit(`else if (${condition}) {`)
  yield* indent(inner())
  yield* emit(`}`)
}

/** Wraps logic in an else block */
export function* else_<C extends WithScope>(inner: () => Gen<C, void>): Gen<C, void> {
  yield* emit(`else {`)
  yield* indent(inner())
  yield* emit(`}`)
}

/** Simplifies the common "const x = yield* unique(); yield* stmt`const ${x} = ...`" pattern */
export function* const_<C extends WithScope>(hint: string, value: string): Gen<C, string> {
  const name = yield* unique(hint)
  yield* stmt`const ${name} = ${value}`
  return name
}

export function* let_<C extends WithScope>(hint: string, value: string): Gen<C, string> {
  const name = yield* unique(hint)
  yield* stmt`let ${name} = ${value}`
  return name
}

export function* panic<C extends WithScope>(code: ErrorCode, message: string): Gen<C, void> {
  const failRef = yield* ref(fail)
  yield* stmt`${failRef}(${JSON.stringify(code)}, ${JSON.stringify(message)})`
}

export function* withDebug<C extends WithScope>(
  o: { debug?: boolean },
  key: string | number,
  inner: () => Gen<C, void>,
): Gen<C, void> {
  if (o.debug) {
    const ctxRef = yield* ref(ctx)
    yield* emit(`${ctxRef}(${key}, () => {`)
    yield* indent(inner())
    yield* emit('});')
  } else {
    yield* inner()
  }
}

/** Emits a while loop */
export function* while_<C extends WithScope>(condition: string, inner: () => Gen<C, void>): Gen<C, void> {
  yield* emit(`while (${condition}) {`)
  yield* indent(inner())
  yield* emit('}')
}

/** Emits a range check with panic */
export function* rangeCheck<C extends WithScope>(
  v: string,
  min: number | null,
  max: number | null,
  code: ErrorCode,
): Gen<C, void> {
  const conditions: string[] = []
  if (min !== null) conditions.push(`${v} < ${min}`)
  if (max !== null) conditions.push(`${v} > ${max}`)
  if (conditions.length === 0) return
  yield* if_(conditions.join(' || '), function* () {
    yield* panic(code, `Value ${v} out of range`)
  })
}

/**
 * Groups multiple codec operations and flattens their pointer increments
 * into a single instruction at the end.
 */
export function* withBlock<C extends WithScope>(cursor: JitCursor, fn: (bc: JitCursor) => Gen<C, void>): Gen<C, void> {
  let staticOffset = 0

  const bc: JitCursor = {
    ...cursor,
    offset: (n = 0) => cursor.offset(staticOffset + n),
    advance: (n: number | string) => {
      // If we receive a string increment OR a 0, we MUST sync the real cursor
      if (typeof n === 'string' || n === 0) {
        if (staticOffset > 0) {
          cursor.advance(staticOffset)
          staticOffset = 0
        }
        if (n !== 0) cursor.advance(n)
      } else {
        staticOffset += n
      }
    },
  }

  yield* fn(bc)
  if (staticOffset > 0) cursor.advance(staticOffset)
}
