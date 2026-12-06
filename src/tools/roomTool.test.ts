import { describe, expect, it } from 'vitest'
import { parseSize } from './roomTool'

describe('parseSize', () => {
  it('reads a typed room size', () => {
    expect(parseSize('3400x2800')).toEqual([3400, 2800])
    expect(parseSize('3400 × 2800')).toEqual([3400, 2800])
    expect(parseSize('3,400 x 2,800')).toEqual([3400, 2800])
    expect(parseSize('3.4 x 2.8m')).toEqual([3400, 2800])
    expect(parseSize('3400*2800mm')).toEqual([3400, 2800])
    expect(parseSize('3400')).toBeNull()
    expect(parseSize('')).toBeNull()
  })
})
