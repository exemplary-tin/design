/**
 * Units. The model stores lengths as integer millimetres; areas are shown in m² and 평.
 * 1 평 is defined as 400/121 m² (≈ 3.3058 m²).
 */
export const M2_PER_PYEONG = 400 / 121

export function m2ToPyeong(m2: number): number {
  return m2 / M2_PER_PYEONG
}

export function pyeongToM2(pyeong: number): number {
  return pyeong * M2_PER_PYEONG
}

/** Square millimetres (what the geometry produces) to square metres. */
export function mm2ToM2(mm2: number): number {
  return mm2 / 1_000_000
}
