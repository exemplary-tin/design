/**
 * The project model (D-004): everything is stored once, as numbers. Lengths are integer millimetres
 * in plan space (x east, y north). Every element carries a level id so floors can be added later (D-003).
 */
export type Id = string

/** A point in plan space, mm. */
export interface Point {
  x: number
  y: number
}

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

/**
 * A straight wall along its centre line from node a to node b. A "separator" is an invisible room
 * divider (an open kitchen, an extended balcony): it bounds rooms but has no body.
 */
export interface Wall {
  id: Id
  levelId: Id
  a: Id
  b: Id
  /** mm */
  thickness: number
  /** mm, from the level's floor */
  height: number
  kind?: 'separator'
}

export type OpeningKind = 'door' | 'double-door' | 'sliding-door' | 'pocket-door' | 'folding-door' | 'window' | 'opening'

/** A door, window or open passage in a wall. It moves with its wall. */
export interface Opening {
  id: Id
  levelId: Id
  wallId: Id
  kind: OpeningKind
  /** Centre of the opening, mm along the wall from its node a. */
  offset: number
  width: number
  height: number
  /** Window sill height above the floor, mm (0 for doors). */
  sill: number
  /** Which side of the wall a door opens to: 1 = left of a→b, -1 = right. */
  side: 1 | -1
  /** Which jamb the hinge (or a sliding door's fixed panel) is at. */
  hinge: 'a' | 'b'
}

/**
 * A room. Its shape is found from the walls around it every time they change; only its name and a
 * point inside it are stored, so a name survives moving, splitting and merging walls.
 */
export interface Room {
  id: Id
  levelId: Id
  name: string
  /** A point inside the room (kept at the best label spot). */
  anchor: Point
  /** Net floor area last time it was found, mm² (decides which name survives a merge). */
  area: number
  /** Where the label was moved to, mm from the automatic spot (D-037). None: the automatic spot. */
  labelOffset?: Point
}

/** A structural column: a rectangle or a circle (width = diameter). */
export interface Column {
  id: Id
  levelId: Id
  x: number
  y: number
  width: number
  depth: number
  round: boolean
  /** Degrees, counter-clockwise. */
  rotation: number
}

/** A dimension line between two points, drawn `offset` mm to the left of a→b. */
export interface Dimension {
  id: Id
  levelId: Id
  a: Point
  b: Point
  offset: number
}

export type NoteColor = 'red' | 'blue' | 'ink'

/** Markup (D-018): a freehand or cleaned-up stroke, an arrow, or a text note. Never becomes walls. */
export interface Note {
  id: Id
  levelId: Id
  kind: 'stroke' | 'arrow' | 'text'
  points: Point[]
  closed?: boolean
  text?: string
  color: NoteColor
}

/** A floor-plan picture to trace over (D-011, D-028). Stored inside the project file. */
export interface Underlay {
  /** PNG or JPEG data URL. */
  src: string
  pxWidth: number
  pxHeight: number
  /** Plan position of the image's top-left corner, mm. */
  x: number
  y: number
  /** Real size of one image pixel, mm. */
  mmPerPx: number
  /** Degrees, counter-clockwise, about the top-left corner. */
  rotation: number
  opacity: number
  fileName: string
}

/**
 * A piece of furniture (M2): a catalogue type built from its kit of parts at this size (D-034, D-036).
 * Its own frame: x across the width from its left (as seen from the front), y from the front (0) to the
 * back, z up. In plan, (x, y) is the centre of its footprint; rotation 0 has its front facing south
 * (plan -y), its back to the north.
 */
export interface Furniture {
  id: Id
  levelId: Id
  /** The catalogue entry it is built from. */
  type: string
  name: string
  x: number
  y: number
  /** Degrees, counter-clockwise. */
  rotation: number
  /** Lift above the floor, mm (a wall shelf; a monitor on a desk). */
  elevation: number
  width: number
  depth: number
  height: number
  /** Material per slot (D-041, D-045). */
  materials: Partial<Record<MaterialSlot, MaterialId>>
  /** The piece's own choices, e.g. { base: 'legs' } or { shape: 'round' }. */
  options: Record<string, string>
  /** The piece it sits on (D-040): it moves and turns with it, and its lift follows that piece's top. */
  on?: Id
  /** A custom piece's outline (type "custom", D-019, D-039), in its own frame: x 0…width, y 0…depth. */
  shape?: Outline
}

/**
 * A closed outline made of straight sides and circular arcs (a custom piece, D-039). Corners run
 * counter-clockwise; side i goes from corner i to corner i + 1 (the last back to the first).
 */
export interface Outline {
  points: Point[]
  /** Per side: how far its middle bows out from the straight line, mm; positive outwards, 0 straight. */
  bulge: number[]
}

export type MaterialSlot = 'main' | 'frame' | 'fabric'
export type MaterialId = 'light-wood' | 'dark-wood' | 'white' | 'black' | 'metal' | 'grey' | 'beige' | 'blue' | 'green'

/** The layers (D-032): fixed, one per kind of thing. */
export type LayerId = 'image' | 'walls' | 'openings' | 'furniture' | 'dimensions' | 'notes' | 'grid'

export interface LayerState {
  /** Shown. A hidden layer can't be selected or snapped to. */
  visible: boolean
  /** Shown, but can't be selected or changed: taps pass through it. Drawing still snaps to it. */
  locked: boolean
}

/** How the drawing is shown (D-032): saved with the project, but changing it is not an undo step. */
export interface ProjectView {
  layers: Record<LayerId, LayerState>
  /** Dimensions layer: the inside sizes of each room (D-027). */
  roomSizes: boolean
  /** Dimensions layer: architect-style dimensions around the outside (D-027). */
  outsideDims: boolean
  /** Dimensions layer: each piece's height in elevations (D-080, D-103). */
  furnitureHeights: boolean
  /** Room labels show centre-line area instead of net area (D-016). */
  centreArea: boolean
  /** Drawing: black lines on white, for printing. Presentation: furniture in its material colours (D-013, D-045). */
  style: 'drawing' | 'presentation'
}

export interface Project {
  /** File format version; files are migrated forward when opened. */
  schemaVersion: 5
  /** Stays the same across saves, so Open can tell versions of one project apart. */
  projectId: Id
  name: string
  levels: Level[]
  nodes: Record<Id, WallNode>
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  rooms: Record<Id, Room>
  columns: Record<Id, Column>
  dimensions: Record<Id, Dimension>
  notes: Record<Id, Note>
  furniture: Record<Id, Furniture>
  underlay: Underlay | null
  view: ProjectView
}
