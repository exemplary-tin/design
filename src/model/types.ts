/**
 * The project model (D-004): everything is stored once, as numbers. Lengths are integer millimetres
 * in plan space (x east, y north). Every element carries a level id so floors can be added later (D-003).
 */
export type Id = string

export interface Level {
  id: Id
  name: string
  /** Floor height above the project's zero, mm. */
  elevation: number
  /** Floor-to-floor height, mm. */
  height: number
}

/** A wall corner or end. Walls that meet share a node: that is what gives clean corners. */
export interface WallNode {
  id: Id
  levelId: Id
  x: number
  y: number
}

/** A straight wall along its centre line from node a to node b. */
export interface Wall {
  id: Id
  levelId: Id
  a: Id
  b: Id
  /** mm */
  thickness: number
  /** mm, from the level's floor */
  height: number
}

export interface Project {
  /** File format version; files are migrated forward when opened. */
  schemaVersion: 1
  /** Stays the same across saves, so Open can tell versions of one project apart. */
  projectId: Id
  name: string
  levels: Level[]
  nodes: Record<Id, WallNode>
  walls: Record<Id, Wall>
}
