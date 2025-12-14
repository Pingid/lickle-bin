import { Backend, Kernel, Mode, Op } from './backend.js'
import { Schema } from './schema/index.js'

export const compile = <Ctx, M extends Mode, K extends Kernel>(
  schema: Schema<any>,
  backend: Backend<Ctx, M, K>,
): Op<M, Ctx, any> => {
  switch (schema.tag) {
    case 'bool':
      return backend.bool()
    case 'i8':
      return backend.i8()
    case 'u8':
      return backend.u8()
    case 'i16':
      return backend.i16(schema.le)
    case 'u16':
      return backend.u16(schema.le)
    case 'f16':
      return backend.f16(schema.le)
    case 'i32':
      return backend.i32(schema.le)
    case 'u32':
      return backend.u32(schema.le)
    case 'f32':
      return backend.f32(schema.le)
    case 'i64':
      return backend.i64(schema.le)
    case 'u64':
      return backend.u64(schema.le)
    case 'f64':
      return backend.f64(schema.le)
    case 'str':
      return backend.str()
    case 'bytes':
      return backend.bytes()
    case 'varint':
      return backend.varint()
    case 'struct': {
      const compiledShape: Record<string, any> = {}
      for (const key in schema.shape) {
        compiledShape[key] = compile(schema.shape[key], backend)
      }
      return backend.struct(compiledShape)
    }
    case 'tuple': {
      const compiledItems = schema.items.map((item) => compile(item, backend))
      return backend.tuple(compiledItems)
    }
    case 'list':
      return backend.list(compile(schema.item, backend), schema)
    default:
      throw new Error(`Unsupported schema type: ${(schema as Schema<any>).tag}`)
  }
}
