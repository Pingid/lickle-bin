import * as b from '../src/index.js'

// 1. Deeply nested object schema
const Level3 = b.struct({
  flag: b.bool(),
  score: b.float32(),
  tags: b.array(b.utf8()),
})

export type Level3Type = b.Infer<typeof Level3>['decode']

const Level2 = b.struct({
  id: b.uint32(),
  meta: b.json<{
    created: string
    updated: string
    extras: { [key: string]: any }
  }>(),
  inner: Level3,
})

export type Level2Type = b.Infer<typeof Level2>['decode']

const Level1 = b.struct({
  name: b.utf8(),
  timestamp: b.bigInt64({ cast: 'number' }),
  nested: Level2,
  list: b.array(Level2),
  optionalNested: b.optional(Level2),
})

export type Level1Type = b.Infer<typeof Level1>['decode']

// 2. Intersection of two large schemas
const UserBase = b.struct({
  userId: b.uint32(),
  username: b.utf8(),
  roles: b.array(b.utf8()),
  active: b.bool(),
})

const UserProfile = b.struct({
  firstName: b.utf8(),
  lastName: b.utf8(),
  email: b.utf8(),
  address: b.struct({
    street: b.utf8(),
    city: b.utf8(),
    country: b.utf8(),
    postalCode: b.uint32(),
  }),
  phoneNumbers: b.array(
    b.struct({
      type: b.utf8(),
      number: b.utf8(),
    }),
  ),
})

const FullUser = b.intersection([UserBase, UserProfile])

export type FullUserType = b.Infer<typeof FullUser>['decode']

// 3. Discriminated union (e.g. different message types)
const TextMessage = b.struct({
  kind: b.literal('text'),
  from: b.uint32(),
  to: b.uint32(),
  text: b.utf8(),
})

const ImageMessage = b.struct({
  kind: b.literal('image'),
  from: b.uint32(),
  to: b.uint32(),
  url: b.utf8(),
  caption: b.optional(b.utf8()),
})

const ReactionMessage = b.struct({
  kind: b.literal('reaction'),
  from: b.uint32(),
  to: b.uint32(),
  emoji: b.utf8(),
})

const Message = b.descriminatedUnion('kind', [TextMessage, ImageMessage, ReactionMessage])

export type MessageType = b.Infer<typeof Message>['decode']

// 4. Tagged union (byte‐tagged)
const AType = b.struct({
  a: b.uint8(),
  data: b.json<{ x: number }>(),
})

const BType = b.struct({
  b: b.uint16(),
  data: b.json<{ y: string }>(),
})

const CType = b.struct({
  c: b.uint32(),
  data: b.json<{ z: boolean }>(),
})

const Tagged = b.taggedUnion({
  A: AType,
  B: BType,
  C: CType,
})

export type TaggedType = b.Infer<typeof Tagged>['decode']

// 5. Tuple with mixed types
const MixedTuple = b.tuple(b.uint8(), b.utf8(), b.bool(), b.array(b.int16()))

export type MixedTupleType = b.Infer<typeof MixedTuple>['decode']

// 6. Large array of complex items
const ComplexItem = b.struct({
  id: b.uint32(),
  payload: b.json<{ [key: string]: any }>(),
  children: b.array(
    b.struct({
      subId: b.uint32(),
      value: b.float64(),
      extras: b.partial(
        b.struct({
          note: b.utf8(),
          count: b.uint32(),
        }),
      ),
    }),
  ),
  timestamp: b.bigUint64({ cast: 'number' }),
})

const BigArray = b.array(ComplexItem)

export type BigArrayType = b.Infer<typeof BigArray>['decode']

// 7. Partial/Optional composition
const BaseConfig = b.struct({
  host: b.utf8(),
  port: b.uint16(),
  secure: b.bool(),
  credentials: b.struct({
    username: b.utf8(),
    password: b.utf8(),
  }),
})

const PartialConfig = b.partial(BaseConfig)

export type PartialConfigType = b.Infer<typeof PartialConfig>['decode']

// Export schemas for benchmarking
export { Level1, Level2, Level3, FullUser, Message, Tagged, MixedTuple, BigArray, PartialConfig }

// Example usage (encode/decode):
// const data: Level1Type = { name: 'foo', timestamp: Date.now(), nested: { ... }, list: [ ... ], optionalNested: undefined }
// const encoded = b.encode(Level1, data)
// const decoded = b.decode(Level1, encoded)
