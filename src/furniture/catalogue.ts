import type { MaterialId, MaterialSlot } from '../model/types'
import { CUSTOM, CUSTOM_KINDS, customKind, customSlots } from './custom'
import type { Len, PartTemplate, Span } from './kit'

/**
 * The starter catalogue (D-033): generic pieces with editable sizes, not real products, each built from
 * the kit of parts (D-034, D-036). Sizes are mm: width × depth × height.
 */

export type Category = 'desks' | 'seating' | 'storage' | 'tables' | 'lighting' | 'rugs' | 'desk-top'

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'desks', label: 'Desks' },
  { id: 'seating', label: 'Seating' },
  { id: 'storage', label: 'Storage' },
  { id: 'tables', label: 'Tables' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'rugs', label: 'Rugs' },
  { id: 'desk-top', label: 'On the desk' },
]

export interface Size {
  w: number
  d: number
  h: number
}

/** What a sketched outline is, for finding catalogue pieces like it (D-035). */
export type OutlineKind = 'rectangle' | 'l' | 'round' | 'other'

export interface PieceOption {
  id: string
  label: string
  values: { id: string; label: string }[]
}

export interface CatalogueEntry {
  type: string
  label: string
  category: Category
  /** Other words the search finds it by. */
  keywords?: string
  size: Size
  min: Size
  max: Size
  /** Size chips in the Properties panel. */
  presets?: (Size & { label?: string; options?: Record<string, string> })[]
  /** Choices; the first value of each is the default. */
  options?: PieceOption[]
  /** The option whose "right" value mirrors the piece left to right (an L-desk's return). */
  hand?: string
  /** The piece's material slots, with what each is called on it and its default. */
  slots: Partial<Record<MaterialSlot, { label: string; default: MaterialId }>>
  /** Small things can sit on its top (D-040). */
  surface?: boolean
  /** It sits on whatever surface it is dropped on (D-040). */
  small?: boolean
  /** Lifted off the floor when placed (a wall shelf), mm. */
  lift?: number
  /** The sketched outlines it matches (D-035), with the choices it takes for each (a round rug). */
  sketch?: Partial<Record<OutlineKind, Record<string, string>>>
  parts: PartTemplate[]
}

// ── Layout shorthands ────────────────────────────────────────────────────────────────────────
const of = (d: 'w' | 'd' | 'h', times = 1, plus = 0, limits: { min?: Len; max?: Len } = {}): Len => ({ of: d, times, plus, ...limits })
/** The frame's length along this axis, less `n` mm. */
const less = (n: number): Len => ({ of: 'span', plus: -n })
const start = (size?: Len, offset?: Len): Span => ({ at: 'start', size, offset })
const end = (size?: Len, offset?: Len): Span => ({ at: 'end', size, offset })
const centre = (size?: Len, offset?: Len): Span => ({ at: 'centre', size, offset })

const LEG = 50

/** A knob or handle on the front of a door or drawer front (in its frame), sticking out 20 mm. */
const knob = (z: Span): PartTemplate => ({ role: 'handle', shape: 'cylinder', x: centre(25), y: start(20, -20), z, slot: 'frame' })

export const CATALOGUE: CatalogueEntry[] = [
  {
    type: 'desk',
    label: 'Straight desk',
    category: 'desks',
    keywords: 'table workstation writing',
    size: { w: 1400, d: 700, h: 740 },
    min: { w: 600, d: 400, h: 600 },
    max: { w: 3000, d: 1200, h: 1100 },
    presets: [
      { w: 1200, d: 600, h: 740 },
      { w: 1400, d: 700, h: 740 },
      { w: 1600, d: 800, h: 740 },
      { w: 1800, d: 800, h: 740 },
    ],
    options: [{ id: 'base', label: 'Base', values: [{ id: 'legs', label: 'Legs' }, { id: 'panels', label: 'Panel ends' }] }],
    slots: { main: { label: 'Top', default: 'light-wood' }, frame: { label: 'Legs', default: 'black' } },
    surface: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'top', shape: 'box', z: end(25), slot: 'main' },
      { role: 'leg', shape: 'box', x: start(LEG, 30), y: start(LEG, 30), z: start(less(25)), mirror: 'xy', when: { option: 'base', is: 'legs' }, slot: 'frame' },
      { role: 'side', shape: 'box', x: start(25, 20), y: centre(less(60)), z: start(less(25)), mirror: 'x', when: { option: 'base', is: 'panels' }, slot: 'main' },
      { role: 'modesty panel', shape: 'box', x: centre(less(90)), y: end(18, 80), z: end(300, 25), when: { option: 'base', is: 'panels' }, slot: 'main' },
    ],
  },
  {
    type: 'l-desk',
    label: 'L-shaped desk',
    category: 'desks',
    keywords: 'corner desk table workstation',
    size: { w: 1600, d: 1500, h: 740 },
    min: { w: 1000, d: 1000, h: 600 },
    max: { w: 2600, d: 2600, h: 1100 },
    presets: [
      { w: 1400, d: 1400, h: 740 },
      { w: 1600, d: 1500, h: 740 },
      { w: 1800, d: 1600, h: 740 },
    ],
    options: [{ id: 'side', label: 'Return', values: [{ id: 'left', label: 'On the left' }, { id: 'right', label: 'On the right' }] }],
    hand: 'side',
    slots: { main: { label: 'Top', default: 'light-wood' }, frame: { label: 'Legs', default: 'black' } },
    surface: true,
    sketch: { l: {} },
    parts: [
      {
        role: 'top',
        shape: 'prism',
        z: end(25),
        // The main run along the back, 600 deep; the return down the left side, 600 wide.
        outline: [
          [0, 0],
          [of('w', 0.5, 0, { max: 600 }), 0],
          [of('w', 0.5, 0, { max: 600 }), of('d', 1, -600, { min: of('d', 0.5) })],
          [of('w'), of('d', 1, -600, { min: of('d', 0.5) })],
          [of('w'), of('d')],
          [0, of('d')],
        ],
        slot: 'main',
      },
      { role: 'leg', shape: 'box', x: start(LEG, 30), y: start(LEG, 30), z: start(less(25)), slot: 'frame' },
      { role: 'leg', shape: 'box', x: start(LEG, of('w', 0.5, -80, { max: 520 })), y: start(LEG, 30), z: start(less(25)), slot: 'frame' },
      { role: 'leg', shape: 'box', x: end(LEG, 30), y: start(LEG, of('d', 1, -570, { min: of('d', 0.5, 30) })), z: start(less(25)), slot: 'frame' },
      { role: 'leg', shape: 'box', x: end(LEG, 30), y: end(LEG, 30), z: start(less(25)), slot: 'frame' },
      { role: 'leg', shape: 'box', x: start(LEG, 30), y: end(LEG, 30), z: start(less(25)), slot: 'frame' },
    ],
  },
  {
    type: 'office-chair',
    label: 'Office chair',
    category: 'seating',
    keywords: 'task chair desk chair swivel',
    size: { w: 650, d: 650, h: 1000 },
    min: { w: 500, d: 500, h: 800 },
    max: { w: 800, d: 800, h: 1300 },
    options: [{ id: 'arms', label: 'Arms', values: [{ id: 'yes', label: 'With arms' }, { id: 'no', label: 'No arms' }] }],
    slots: { fabric: { label: 'Seat', default: 'grey' }, frame: { label: 'Base', default: 'black' } },
    sketch: { rectangle: {}, round: {} },
    parts: [
      { role: 'base leg', shape: 'box', x: centre(50), y: start(of('d', 0.5, -30), 30), z: start(35, 60), around: 5, slot: 'frame' },
      { role: 'caster', shape: 'cylinder', x: centre(50), y: start(50, 10), z: start(60), around: 5, slot: 'black' },
      { role: 'column', shape: 'cylinder', x: centre(60), y: centre(60), z: start(285, 95), slot: 'frame' },
      { role: 'seat', shape: 'rounded', radius: 50, x: centre(less(130)), y: start(less(160), 50), z: start(75, 380), slot: 'fabric' },
      { role: 'back support', shape: 'box', x: centre(40), y: end(30, 100), z: start(120, 420), slot: 'frame' },
      { role: 'back', shape: 'rounded', radius: 40, x: centre(less(170)), y: end(55, 110), z: start(of('h', 1, -500), 500), tilt: 8, slot: 'fabric' },
      { role: 'arm', shape: 'box', x: start(60, 15), y: start(240, 150), z: start(30, 630), mirror: 'x', when: { option: 'arms', is: 'yes' }, slot: 'black' },
      { role: 'arm post', shape: 'box', x: start(30, 30), y: start(40, 270), z: start(175, 455), mirror: 'x', when: { option: 'arms', is: 'yes' }, slot: 'black' },
    ],
  },
  {
    type: 'side-chair',
    label: 'Side chair',
    category: 'seating',
    keywords: 'dining chair guest chair',
    size: { w: 450, d: 520, h: 820 },
    min: { w: 380, d: 400, h: 700 },
    max: { w: 600, d: 650, h: 1100 },
    slots: { main: { label: 'Seat and back', default: 'light-wood' }, frame: { label: 'Frame', default: 'light-wood' } },
    sketch: { rectangle: {} },
    parts: [
      { role: 'leg', shape: 'box', x: start(35, 15), y: start(35, 15), z: start(440), mirror: 'x', slot: 'frame' },
      { role: 'back post', shape: 'box', x: start(35, 15), y: end(35, 15), z: start(), mirror: 'x', slot: 'frame' },
      { role: 'seat', shape: 'box', x: centre(less(10)), y: start(less(10), 5), z: start(30, 440), slot: 'main' },
      { role: 'back', shape: 'box', x: centre(less(70)), y: end(20, 22), z: end(160, 30), slot: 'main' },
    ],
  },
  {
    type: 'armchair',
    label: 'Reading armchair',
    category: 'seating',
    keywords: 'lounge chair easy chair sofa',
    size: { w: 800, d: 850, h: 900 },
    min: { w: 650, d: 700, h: 700 },
    max: { w: 1100, d: 1100, h: 1200 },
    slots: { fabric: { label: 'Upholstery', default: 'beige' }, frame: { label: 'Legs', default: 'dark-wood' } },
    sketch: { rectangle: {} },
    parts: [
      { role: 'leg', shape: 'box', x: start(40, 40), y: start(40, 40), z: start(100), mirror: 'xy', slot: 'frame' },
      { role: 'base', shape: 'box', x: centre(less(300)), y: start(less(260)), z: start(230, 100), slot: 'fabric' },
      { role: 'seat cushion', shape: 'rounded', radius: 40, x: centre(less(310)), y: start(less(270), 10), z: start(110, 330), slot: 'fabric' },
      { role: 'arm', shape: 'rounded', radius: 50, x: start(150), z: start(520, 100), mirror: 'x', slot: 'fabric' },
      { role: 'back', shape: 'rounded', radius: 50, x: centre(less(300)), y: end(170, 90), z: start(less(100), 100), tilt: 6, slot: 'fabric' },
    ],
  },
  {
    type: 'bookcase',
    label: 'Open bookcase',
    category: 'storage',
    keywords: 'shelves shelving bookshelf',
    size: { w: 800, d: 300, h: 1800 },
    min: { w: 300, d: 200, h: 400 },
    max: { w: 2000, d: 600, h: 2600 },
    presets: [
      { label: 'Low', w: 800, d: 300, h: 900 },
      { w: 800, d: 300, h: 1800 },
      { label: 'Tall', w: 600, d: 300, h: 2100 },
    ],
    slots: { main: { label: 'Body', default: 'white' } },
    surface: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'side', shape: 'box', x: start(18), z: start(), mirror: 'x', slot: 'main' },
      { role: 'top', shape: 'box', x: centre(less(36)), z: end(18), slot: 'main' },
      { role: 'plinth', shape: 'box', x: centre(less(36)), y: start(less(20), 20), z: start(60), slot: 'main' },
      { role: 'bottom', shape: 'box', x: centre(less(36)), y: start(less(6)), z: start(18, 60), slot: 'main' },
      { role: 'back', shape: 'box', x: centre(less(36)), y: end(6), slot: 'main' },
      {
        role: 'shelf',
        shape: 'box',
        x: centre(less(36)),
        y: start(less(8)),
        z: start(less(96), 78),
        // A shelf about every 350 mm of height (D-034).
        repeat: { axis: 'z', mode: 'spread', count: { per: 350, add: -1, min: 0 }, size: 18 },
        slot: 'main',
      },
    ],
  },
  {
    type: 'cabinet',
    label: 'Cabinet with doors',
    category: 'storage',
    keywords: 'cupboard wardrobe storage',
    size: { w: 800, d: 450, h: 750 },
    min: { w: 300, d: 250, h: 300 },
    max: { w: 2400, d: 700, h: 2600 },
    presets: [
      { label: 'Low', w: 800, d: 450, h: 750 },
      { label: 'Tall', w: 800, d: 450, h: 1800 },
      { label: 'Wide', w: 1200, d: 450, h: 750 },
    ],
    slots: { main: { label: 'Body', default: 'white' }, frame: { label: 'Knobs', default: 'metal' } },
    surface: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'body', shape: 'box', y: start(less(38), 38), slot: 'main' },
      {
        role: 'door',
        shape: 'box',
        x: start(less(4), 2),
        y: start(18, 20),
        z: start(less(4), 2),
        // A door per 600 mm of width or less (D-034).
        repeat: { axis: 'x', mode: 'fill', count: { per: 600, up: true }, gap: 4 },
        slot: 'main',
        parts: [knob(end(25, of('h', 1, -1000, { min: 80 })))],
      },
    ],
  },
  {
    type: 'drawers',
    label: 'Drawer unit',
    category: 'storage',
    keywords: 'pedestal chest of drawers',
    size: { w: 400, d: 500, h: 600 },
    min: { w: 300, d: 350, h: 300 },
    max: { w: 1000, d: 700, h: 1400 },
    slots: { main: { label: 'Body', default: 'white' }, frame: { label: 'Handles', default: 'metal' } },
    surface: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'body', shape: 'box', y: start(less(38), 38), slot: 'main' },
      {
        role: 'drawer front',
        shape: 'box',
        x: start(less(4), 2),
        y: start(18, 20),
        z: start(less(4), 2),
        // The drawer fronts share the height, about 220 mm each.
        repeat: { axis: 'z', mode: 'fill', count: { per: 220, min: 2, max: 8 }, gap: 4 },
        slot: 'main',
        parts: [{ role: 'handle', shape: 'box', x: centre(of('w', 0.45)), y: start(20, -20), z: end(15, 35), slot: 'frame' }],
      },
    ],
  },
  {
    type: 'wall-shelf',
    label: 'Wall shelf',
    category: 'storage',
    keywords: 'shelf floating shelf',
    size: { w: 800, d: 250, h: 200 },
    min: { w: 300, d: 120, h: 20 },
    max: { w: 2400, d: 500, h: 600 },
    slots: { main: { label: 'Shelf', default: 'light-wood' }, frame: { label: 'Brackets', default: 'black' } },
    surface: true,
    lift: 1400,
    sketch: { rectangle: {} },
    parts: [
      { role: 'board', shape: 'box', z: end(25), slot: 'main' },
      { role: 'bracket', shape: 'box', x: start(20, 60), y: end(less(30)), z: start(less(25)), mirror: 'x', when: { dim: 'h', min: 60 }, slot: 'frame' },
    ],
  },
  {
    type: 'side-table',
    label: 'Side table',
    category: 'tables',
    keywords: 'end table coffee table',
    size: { w: 450, d: 450, h: 550 },
    min: { w: 300, d: 300, h: 300 },
    max: { w: 900, d: 900, h: 800 },
    options: [{ id: 'shape', label: 'Shape', values: [{ id: 'square', label: 'Square' }, { id: 'round', label: 'Round' }] }],
    slots: { main: { label: 'Top', default: 'light-wood' }, frame: { label: 'Legs', default: 'black' } },
    surface: true,
    sketch: { rectangle: { shape: 'square' }, round: { shape: 'round' } },
    parts: [
      { role: 'top', shape: 'box', z: end(20), when: { option: 'shape', is: 'square' }, slot: 'main' },
      { role: 'leg', shape: 'box', x: start(30, 20), y: start(30, 20), z: start(less(20)), mirror: 'xy', when: { option: 'shape', is: 'square' }, slot: 'frame' },
      { role: 'top', shape: 'cylinder', z: end(20), when: { option: 'shape', is: 'round' }, slot: 'main' },
      { role: 'pedestal', shape: 'cylinder', x: centre(50), y: centre(50), z: start(less(20)), when: { option: 'shape', is: 'round' }, slot: 'frame' },
      { role: 'foot', shape: 'cylinder', x: centre(of('w', 0.6)), y: centre(of('d', 0.6)), z: start(20), when: { option: 'shape', is: 'round' }, slot: 'frame' },
    ],
  },
  {
    type: 'floor-lamp',
    label: 'Floor lamp',
    category: 'lighting',
    keywords: 'standing lamp light',
    size: { w: 400, d: 400, h: 1600 },
    min: { w: 200, d: 200, h: 1000 },
    max: { w: 700, d: 700, h: 2200 },
    slots: { fabric: { label: 'Shade', default: 'beige' }, frame: { label: 'Stand', default: 'black' } },
    sketch: { round: {} },
    parts: [
      { role: 'foot', shape: 'cylinder', x: centre(of('w', 0.7)), y: centre(of('d', 0.7)), z: start(25), slot: 'frame' },
      { role: 'pole', shape: 'cylinder', x: centre(25), y: centre(25), z: start(of('h', 1, -175), 25), slot: 'frame' },
      { role: 'shade', shape: 'cone', taper: 0.7, z: end(320), slot: 'fabric' },
    ],
  },
  {
    type: 'desk-lamp',
    label: 'Desk lamp',
    category: 'lighting',
    keywords: 'task lamp light',
    size: { w: 160, d: 350, h: 450 },
    min: { w: 100, d: 200, h: 250 },
    max: { w: 300, d: 700, h: 800 },
    slots: { main: { label: 'Lamp', default: 'black' } },
    small: true,
    parts: [
      { role: 'foot', shape: 'cylinder', y: end(of('w')), z: start(20), slot: 'main' },
      { role: 'upright', shape: 'box', x: centre(20), y: end(20, of('w', 0.5, -10)), z: start(of('h', 1, -60), 20), slot: 'main' },
      { role: 'arm', shape: 'box', x: centre(20), y: start(of('d', 1, -100, { min: 50 }), 60), z: end(20, 40), slot: 'main' },
      { role: 'head', shape: 'cone', taper: 0.4, x: centre(of('w', 0.75)), y: start(of('w', 0.75), 10), z: end(90, 20), slot: 'main' },
    ],
  },
  {
    type: 'rug',
    label: 'Rug',
    category: 'rugs',
    keywords: 'carpet mat',
    size: { w: 2000, d: 1400, h: 10 },
    min: { w: 600, d: 600, h: 5 },
    max: { w: 5000, d: 5000, h: 40 },
    presets: [
      { w: 1600, d: 1200, h: 10, options: { shape: 'rectangle' } },
      { w: 2000, d: 1400, h: 10, options: { shape: 'rectangle' } },
      { w: 2400, d: 1700, h: 10, options: { shape: 'rectangle' } },
      { label: 'Round', w: 1500, d: 1500, h: 10, options: { shape: 'round' } },
    ],
    options: [{ id: 'shape', label: 'Shape', values: [{ id: 'rectangle', label: 'Rectangle' }, { id: 'round', label: 'Round' }] }],
    slots: { fabric: { label: 'Rug', default: 'grey' } },
    sketch: { rectangle: { shape: 'rectangle' }, round: { shape: 'round' } },
    parts: [
      { role: 'rug', shape: 'box', when: { option: 'shape', is: 'rectangle' }, slot: 'fabric' },
      { role: 'rug', shape: 'cylinder', when: { option: 'shape', is: 'round' }, slot: 'fabric' },
    ],
  },
  {
    type: 'monitor',
    label: 'Monitor',
    category: 'desk-top',
    keywords: 'screen display computer',
    size: { w: 600, d: 200, h: 450 },
    min: { w: 300, d: 150, h: 250 },
    max: { w: 1300, d: 300, h: 700 },
    presets: [
      { label: '24″', w: 540, d: 200, h: 420 },
      { label: '27″', w: 615, d: 200, h: 460 },
      { label: '32″', w: 715, d: 220, h: 520 },
    ],
    slots: { main: { label: 'Frame', default: 'black' } },
    small: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'foot', shape: 'box', x: centre(of('w', 0.4, 0, { max: 260 })), y: start(less(10)), z: start(15), slot: 'main' },
      { role: 'neck', shape: 'box', x: centre(60), y: end(25, 40), z: start(of('h', 1, -200), 15), slot: 'main' },
      { role: 'screen', shape: 'box', y: end(30, 65), z: start(less(110), 110), slot: 'main' },
      { role: 'display', shape: 'box', x: centre(less(20)), y: end(2, 95), z: start(less(130), 120), slot: 'black' },
    ],
  },
  {
    type: 'laptop',
    label: 'Laptop',
    category: 'desk-top',
    keywords: 'computer notebook',
    size: { w: 340, d: 240, h: 230 },
    min: { w: 250, d: 170, h: 150 },
    max: { w: 450, d: 330, h: 320 },
    slots: { main: { label: 'Case', default: 'metal' } },
    small: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'base', shape: 'box', y: start(less(50)), z: start(18), slot: 'main' },
      { role: 'screen', shape: 'box', y: end(8, 50), z: start(less(25), 10), tilt: 15, slot: 'main' },
    ],
  },
  {
    type: 'tower',
    label: 'Computer tower',
    category: 'desk-top',
    keywords: 'pc computer case',
    size: { w: 200, d: 450, h: 450 },
    min: { w: 150, d: 300, h: 300 },
    max: { w: 300, d: 600, h: 650 },
    slots: { main: { label: 'Case', default: 'black' } },
    small: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'case', shape: 'box', y: start(less(5), 5), slot: 'main' },
      { role: 'front', shape: 'box', x: centre(less(10)), y: start(5), z: centre(less(10)), slot: 'black' },
    ],
  },
  {
    type: 'console',
    label: 'Console',
    category: 'storage',
    keywords: 'sideboard credenza storage cabinet',
    size: { w: 1200, d: 400, h: 800 },
    min: { w: 600, d: 300, h: 500 },
    max: { w: 2400, d: 600, h: 1200 },
    presets: [
      { w: 1000, d: 400, h: 800 },
      { w: 1200, d: 400, h: 800 },
      { w: 1600, d: 450, h: 750 },
    ],
    slots: { main: { label: 'Body', default: 'dark-wood' }, frame: { label: 'Legs and knobs', default: 'black' } },
    surface: true,
    sketch: { rectangle: {} },
    parts: [
      { role: 'leg', shape: 'box', x: start(40, 30), y: start(40, 40), z: start(150), mirror: 'xy', slot: 'frame' },
      { role: 'body', shape: 'box', y: start(less(38), 38), z: start(less(150), 150), slot: 'main' },
      {
        role: 'door',
        shape: 'box',
        x: start(less(4), 2),
        y: start(18, 20),
        z: start(less(154), 152),
        repeat: { axis: 'x', mode: 'fill', count: { per: 600, up: true }, gap: 4 },
        slot: 'main',
        parts: [knob(end(25, 100))],
      },
    ],
  },
]

const byType = new Map(CATALOGUE.map((e) => [e.type, e]))

/** A plain box for a type this version doesn't know (a file from a newer version). */
const UNKNOWN: CatalogueEntry = {
  type: 'unknown',
  label: 'Piece',
  category: 'storage',
  size: { w: 600, d: 600, h: 600 },
  min: { w: 10, d: 10, h: 1 },
  max: { w: 10000, d: 10000, h: 5000 },
  slots: { main: { label: 'Body', default: 'white' } },
  parts: [{ role: 'body', shape: 'box', slot: 'main' }],
}

/** A sketched custom piece (D-039): its parts come from its outline (custom.ts), not from templates. */
export const CUSTOM_ENTRY: CatalogueEntry = {
  type: CUSTOM,
  label: 'Custom piece',
  category: 'tables',
  size: { w: 1000, d: 600, h: 740 },
  min: { w: 20, d: 20, h: 5 },
  max: { w: 10000, d: 10000, h: 3000 },
  options: [{ id: 'kind', label: 'Kind', values: CUSTOM_KINDS }],
  slots: customSlots('legs'),
  surface: true,
  parts: [],
}
byType.set(CUSTOM, CUSTOM_ENTRY)

export function entryOf(type: string): CatalogueEntry {
  return byType.get(type) ?? UNKNOWN
}

/** A piece's material slots: its catalogue entry's, or for a custom piece those of its kind. */
export function slotsOf(f: { type: string; options: Record<string, string> }): CatalogueEntry['slots'] {
  return f.type === CUSTOM ? customSlots(customKind(f.options)) : entryOf(f.type).slots
}

/** The options a piece has: its own choices, with defaults for any it hasn't made. */
export function optionsFor(e: CatalogueEntry, chosen: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const o of e.options ?? []) {
    const v = chosen[o.id]
    out[o.id] = v !== undefined && o.values.some((x) => x.id === v) ? v : o.values[0]!.id
  }
  return out
}

/** Entries whose name, category or keywords contain the search text. */
export function searchCatalogue(text: string, category: Category | null): CatalogueEntry[] {
  const q = text.trim().toLowerCase()
  return CATALOGUE.filter((e) => {
    if (category && e.category !== category) return false
    if (!q) return true
    const cat = CATEGORIES.find((c) => c.id === e.category)?.label ?? ''
    return `${e.label} ${cat} ${e.keywords ?? ''}`.toLowerCase().includes(q)
  })
}
