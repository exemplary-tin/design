import type { Vec2 } from '../geometry/vec'

/** A pointer event as tools see it: plan position plus what they need to judge screen distances. */
export interface ToolPointer {
  /** Position on the plan, mm (not snapped). */
  plan: Vec2
  /** Position in the drawing area, CSS px. */
  screen: Vec2
  type: 'mouse' | 'pen' | 'touch'
  /** Screen pixels per mm, to turn pixel tolerances into plan distances. */
  zoom: number
  time: number
  /** Shift held (adds to the selection). */
  shift: boolean
}

/**
 * A plan tool. The plan view handles moving around (drag, pinch, wheel, keys) and hands the rest to
 * the active tool.
 */
export interface Tool {
  /** A press. Return false to let the view pan instead (e.g. a press on empty paper). */
  down(e: ToolPointer): boolean
  /** Pointer moves while pressed. */
  move(e: ToolPointer): void
  up(e: ToolPointer): void
  /** Pointer moves without pressing (mouse, hovering Pencil). */
  hover(e: ToolPointer): void
  /** The press turned into a two-finger gesture: undo whatever the press started. */
  cancel(): void
  /** The pointer left the plan. */
  leave(): void
  /** A key on the plan. Return true when used. */
  key(e: KeyboardEvent): boolean
  /** A tap that the view treated as the start of a pan but that didn't move (e.g. a finger tap). */
  tap?(e: ToolPointer): void
}
