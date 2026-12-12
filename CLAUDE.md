# Design — browser interior design tool

A floor-plan-first interior design tool: live elevations and sections, optional RCP and site plan, realistic 3D.
Live at https://exemplary-tin.github.io/design/ (deployed by `.github/workflows/deploy.yml` on every push to `main`).

## Read at session start
1. `docs/DESIGN.md`: owner's context, open questions and the decision log. Pick up from *Open questions* and the
   milestone list (D-017).
2. This file's rules below.

## Rules
- **Talk before build (D-001).** No new feature or milestone until the conversation has settled what and why.
  Raise each choice as a question with a recommendation and its reasoning; explain unfamiliar concepts plainly,
  with examples from this project.
- **Log every agreed decision** in `docs/DESIGN.md` as `D-NNN · YYYY-MM-DD · decision — rationale`, append-only;
  a changed decision gets a new line that says `supersedes D-NNN`. Log only what the owner agreed.
- **Public repo (D-008).** Never commit project files, floor-plan images, exports or personal details (the owner's
  site, location, age, email). Commits use the noreply address set in the repo's local git config.
- **One step at a time (D-017, D-022).** Each milestone step (or agreed group of steps) is pushed, deployed and
  tried by the owner on a computer and the iPad before the next one starts.
- The owner works through remote control: send screenshots with SendUserFile and give the Pages URL; a file on this
  PC doesn't reach them on its own.
- Records in English; dates as `YYYY-MM-DD`; one commit per logical change, then push.

## Architecture rules (from the agreed plan)
- One model, many drawings (D-004): the project model is the only thing edited; every view is derived from it.
- Lengths are integer millimetres. Plan axes are y-up; SVG is y-down; three.js is y-up with the plan on x/z —
  convert only through `src/geometry/frames.ts`.
- `src/geometry/`, `src/derive/` and view builders are pure: they never import React, three.js or the store.
- After every committed edit, one `normalize()` step keeps the wall graph valid (merge near nodes, split walls at
  T-junctions and crossings, re-attach openings, match rooms).
- Undo/redo: one transaction per gesture; derived geometry, selection, camera and the underlay image stay out of
  history.

## Commands
Node.js is installed at `C:\Program Files\nodejs` (a shell started before the install may need it added to PATH).
- `npm run dev` — dev server at http://localhost:5173/design/
- `npm test` — unit tests (Vitest)
- `npm run e2e` — browser tests (Playwright: desktop Chromium + WebKit iPad emulation) against the built site
- `npm run build` — type check + production build into `dist/` (served under `/design/`)
- `npm run preview` — serve the built `dist/` at http://localhost:4173/design/
- Add `?debug` to the URL to expose the editor store as `window.editor` (browser tests use it to read the model).
- Browser tests force the fallback Save (download) and Open (file input) paths (`useFallbackFiles`), because Chrome's
  own file pickers and the iPad share sheet can't be driven by a test; those two paths are checked by hand.

## Layout
- `src/model/` — data types (`types.ts`: walls, openings, rooms, columns, furniture, dimensions, notes, plan image,
  layers, drawing style), units, ids, defaults, presets and materials (`project.ts`). Data only. File format version 5
  (a custom piece's outline); older files are upgraded on open.
- `src/commands/` — edits on a project: `walls.ts`, `move.ts`, `openings.ts`, `rooms.ts` (`syncRooms`), `items.ts`
  (columns, dimensions, notes, plan image, delete any mix), `furniture.ts` (add, move, turn, resize, duplicate; what
  sits on what, `syncFurniture`), `layers.ts` (which layer a thing is on; shown, locked), `normalize.ts` (runs after
  every committed edit: graph clean-up, re-attach openings, match rooms, settle furniture).
- `src/furniture/` — pure: `kit.ts` (the kit of parts: part templates as data, D-036), `catalogue.ts` (the starter
  pieces as data), `build.ts` (a piece's parts at its size and options, smart sizing D-034), `custom.ts` (a custom piece's parts
  from its outline: top on legs, block or slab, D-039), `solid.ts` (a part's 3D corner points), `symbol.ts` (top-view plan
  symbols, footprints), `colour.ts` (a part's colour in the presentation style), `place.ts` (wall snap, what a small piece sits on).
- `src/geometry/` — pure maths: `vec`, `segment`, `frames` (axis conventions; view space for elevations: x along, y up),
  `grid`, `snap`, `offset`, `clip`, `affine`, `shapes` (stroke clean-up), `outline` (outlines of straight sides and arcs),
  `rooms` (room shapes, areas and sides with their walls), `graph/faces`, `walls/joins` (mitres).
- `src/views/` — pure, the drawings made from the model besides the plan (M3): `elevation.ts` (each room's elevations and
  their drawings, cached per project), `figures.ts` (door and window figures), `paint.ts` (what covers what), `hit.ts`
  (picking in a drawing, tap again for what is behind), `dims.ts` (an elevation's dimension rows and furniture heights),
  `drag.ts` (what a drag in an elevation may move, which ways, with its snapping).
- `src/derive/` — model → geometry and drawing data, cached per project version (`plan.ts`, `drawing.ts`).
- `src/store/editor.ts` — Zustand store: project + undo/redo (Immer patches), `setDisplay` for layer state, image
  opacity and drawing style (saved in the project, not undo steps, D-032), tools and their settings, the piece in hand
  (`hand`), tool previews (`ghost`), drag preview, selection, file state, notices, the elevation pane (`elevation`: open,
  full screen, size, room and wall; UI state each device remembers, not in the project or the history).
- `src/tools/` — plan tools behind one `Tool` interface: `selectTool`, `wallTool`, `roomTool`, `furnitureTool`
  (place from the catalogue; with nothing in hand, Select limited to furniture), `placeTools` (door and window,
  column, measure, note, set scale, move image); `common.ts` (snap targets, hit tests — both skip hidden
  layers; hit tests skip locked ones); `index.ts` (`switchTool`, which won't enter a tool whose layer is hidden or
  locked). `src/input/` — navigation maths.
- `src/io/` — `projectFile.ts` (format, validation, migrations), `fileAccess.ts`, `autosave.ts`, `imageImport.ts`
  (PNG/JPG; HEIC and PDF converted).
- `src/ui/` — React: `PlanCanvas` (gestures, camera), `PlanLayers` (everything drawn), `DimView` (a dimension line, shared
  by the plan and the elevations), `OptionsBar`,
  `PropertiesPanel`, `CataloguePanel` (furniture), `LayersPanel` (drawing style, show/lock per layer, dimension options), `PlanImageControls` (import, set scale,
  move, opacity), `fileActions.ts`, bars and dialogs. `Views` (the plan and the elevation pane side by side or stacked,
  the divider, full screen), `ElevationPane` (room list, ‹ ›, Fit, full screen), `ElevationCanvas` (its own camera:
  in Select a drag moves a piece, door or window, elsewhere it pans; pinch and wheel zoom, a tap picks; no keys; the
  fit leaves room for the dimensions and, in full screen, the Properties panel), `ElevationLayers` (the drawing, its
  dimensions and the snap guide), `elevationPrefs.ts`.
- `tests/e2e/` — Playwright specs and helpers. `docs/DESIGN.md` — decisions. `NOTICES.md` — third-party licences
  (texts shipped in `public/licenses/`). `.github/workflows/deploy.yml` — test, build and deploy to Pages.
- Still to come (see the plan in `docs/DESIGN.md`): in `views/` sections, RCP and site plan; `three/`.

## Working on this PC
- Edit files with the editor tools, or Python reading and writing UTF-8. Never with Windows PowerShell's
  `Get-Content` / `Set-Content`: they read UTF-8 files as the Korean code page and mangle non-ASCII characters.
- In inline Python, write non-ASCII characters as escapes; the shell may hand them over in the wrong encoding.
