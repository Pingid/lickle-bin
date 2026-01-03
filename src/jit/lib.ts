export type Scope = {
  ref: (value: any) => string
  emit: (s: string) => void
  unique: (hint: string) => string
  indent: (cb: () => void) => void
  collect: () => { code: string; refValues: any[]; refKeys: string[] }
}

const createScope = (reserved: string[] = []): Scope => {
  const counters = new Map<string, number>()
  const used = new Set<string>(reserved)
  const refs = new Map<any, string>()
  const refValues: any[] = []
  const lines: string[] = []
  let indent = ''

  return {
    ref: (value: any) => {
      let refId = refs.get(value)
      if (!refId) {
        refId = `__r${refs.size}`
        refs.set(value, refId)
        refValues.push(value)
      }
      return refId
    },
    emit: (s: string) => {
      lines.push(indent + s)
    },
    unique: (hint: string) => {
      let count = counters.get(hint) ?? 0
      let name = count === 0 ? hint : `${hint}_${count}`

      while (used.has(name)) {
        count++
        name = `${hint}_${count}`
      }

      counters.set(hint, count + 1)
      used.add(name)
      return name
    },
    indent: (cb: () => void) => {
      indent += '  '
      cb()
      indent = indent.slice(0, -2)
    },
    collect: () => ({
      code: lines.join('\n'),
      refValues,
      refKeys: Array.from(refs.values()),
    }),
  }
}

export type WithScope = { scope: Scope }
export type Gen<Ctx, T = void> = Generator<void, T, Ctx>

export function* use<C, K extends keyof C>(dep: K): Gen<C, C[K]> {
  const ctx: C = yield
  return ctx[dep]
}

export function* scope<C extends { scope: Scope }>(): Gen<C, Scope> {
  return yield* use('scope')
}

export function* ref<C extends WithScope, T>(value: T): Gen<C, any> {
  const s = yield* scope()
  return s.ref(value)
}

export function* emit<C extends WithScope>(code: string): Gen<C, string> {
  const s = yield* scope()
  s.emit(code)
  return code
}

export function* unique<C extends WithScope>(hint: string): Gen<C, string> {
  const s = yield* scope()
  return s.unique(hint)
}

export function* indent<C extends WithScope>(cb: Gen<C, void>): Gen<C, void> {
  const ctx: C = yield
  const s = yield* scope()
  s.indent(() => runGen(ctx, cb))
}

type UtilityFactory<T> = (scope: Scope) => T
type UtilityRegistry = Record<string, UtilityFactory<any>>
type ContextFromRegistry<R extends UtilityRegistry> = { [K in keyof R]: ReturnType<R[K]> }

export const compiler = (): CompilerBuilder<{}> => createBuilder({})

export const utility = <T>(factory: UtilityFactory<T>): UtilityFactory<T> => factory

export interface CompilerBuilder<C extends UtilityRegistry> {
  with<K extends string, T>(key: K, factory: UtilityFactory<T>): CompilerBuilder<C & Record<K, UtilityFactory<T>>>
  compile<F extends Fn>(
    name: string,
    args: ArgNames<F>,
    body: (...args: Names<Params<F>>) => Gen<ContextFromRegistry<C> & WithScope, void>,
  ): F
}

type Fn = (...args: any[]) => any
type Params<F> = F extends (...args: infer A) => any ? A : never
type Names<T extends any[]> = { [K in keyof T]: string }
type Length<T extends any[]> = T['length']
type ArgNames<F extends Fn> = Names<Params<F>> & { length: Length<Params<F>> }

const createBuilder = <R extends UtilityRegistry>(registry: R): CompilerBuilder<R> => ({
  with<K extends string, T>(key: K, factory: UtilityFactory<T>) {
    return createBuilder({ ...registry, [key]: factory } as R & Record<K, UtilityFactory<T>>)
  },

  compile<F extends Fn>(
    name: string,
    args: ArgNames<F>,
    body: (...args: Names<Params<F>>) => Gen<ContextFromRegistry<R> & WithScope, void>,
  ): F {
    const scope = createScope(args as string[])

    // Build context with all registered utilities
    const ctx = { scope } as ContextFromRegistry<R> & WithScope
    for (const [key, factory] of Object.entries(registry)) {
      ;(ctx as any)[key] = factory(scope)
    }

    scope.emit(`function ${name}(${args.join(', ')}) {`)
    scope.indent(() => runGen(ctx, body(...(args as Names<Params<F>>))))
    scope.emit('}')

    const compiled = scope.collect()

    try {
      const factory = new Function(...compiled.refKeys, `return ${compiled.code}`)
      const fn = factory(...compiled.refValues)
      ;(fn as any)._code = compiled.code
      return fn
    } catch (e) {
      console.error('JIT COMPILATION ERROR for', name + ':')
      console.error(compiled.code)
      throw e
    }
  },
})

export const runGen = <C>(ctx: C, gen: Gen<C, any>): void => {
  let result = gen.next(ctx)
  while (!result.done) result = gen.next(ctx)
}
