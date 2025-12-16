import { it, expect, describe } from 'vitest'
import { build } from './lib.js'

it('should write and read a boolean', () => {
  const code = build((ops) => {
    // ops.if(
    //   ops.eq(ops.literal(true), true),
    //   () => ops.literal(1),
    //   () => ops.literal(0),
    // )
    // ops.let('value', ops.ternary(ops.raw<boolean>('value'), ops.literal(1), ops.literal(0)))
  })
  console.log(code)
  //   expect(v).toBe(1)
})
