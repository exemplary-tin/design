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
- `src/model/` — data types (`types.ts`), units, ids, project defaults. Data only.
- `src/commands/` — edits on a project: `walls.ts` (add a chain, delete, length, props), `move.ts` (slide a wall,
  move corners), `normalize.ts` (runs after every committed edit).
- `src/geometry/` — pure maths: `vec`, `segment`, `frames` (axis conventions), `grid`, `snap`, `offset`,
  `walls/joins.ts` (mitred wall outlines).
- `src/derive/` — model → geometry, cached per project version.
- `src/store/editor.ts` — Zustand store: project + undo/redo (Immer patches), tool, settings, draft, selection,
  drag preview, file state, notices.
- `src/io/` — `projectFile.ts` (file format, validation with valibot, migrations), `fileAccess.ts` (save in place on
  Chrome/Edge, share sheet on iPad, download elsewhere; open), `autosave.ts` (one drawing per browser, IndexedDB).
- `src/tools/` — plan tools (`wallTool`, `selectTool`) behind one `Tool` interface; `src/input/` — navigation maths.
- `src/ui/` — React: `PlanCanvas` (gestures, camera), `PlanLayers` (walls, preview, handles, box, snap marks),
  `fileActions.ts` (save/open/new/restore/autosave), panels and bars.
- `tests/e2e/` — Playwright specs and helpers. `docs/DESIGN.md` — decisions. `.github/workflows/deploy.yml` —
  test, build and deploy to Pages.
- Still to come (see the plan in `docs/DESIGN.md`): `furniture/`, `views/` (elevation, section, RCP, site),
  `three/`.
