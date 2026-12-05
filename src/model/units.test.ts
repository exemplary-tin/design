import { describe, expect, it } from 'vitest'
import { M2_PER_PYEONG, m2ToPyeong, mm2ToM2, pyeongToM2 } from './units'

describe('units', () => {
  it('defines 1 평 as 400/121 m²', () => {
    expect(M2_PER_PYEONG).toBeCloseTo(3.305785, 6)
  })

  it('converts a common 84 m² apartment to about 25.4 평', () => {
    expect(m2ToPyeong(84)).toBeCloseTo(25.41, 2)
  })

  it('round-trips between m² and 평', () => {
    expect(pyeongToM2(m2ToPyeong(59))).toBeCloseTo(59, 10)
  })

  it('converts a 3.6 m × 3.0 m room from mm² to m²', () => {
    expect(mm2ToM2(3600 * 3000)).toBe(10.8)
  })
})
