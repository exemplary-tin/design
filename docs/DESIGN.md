# Design — browser interior design tool

What this project is, why it exists, and every decision made along the way.

**Decision log format:** `D-NNN · YYYY-MM-DD · decision — rationale`.
Append-only: when a decision changes, a new line says `supersedes D-NNN` and the old line stays.
This repo is public: personal details stay out of it (D-008).

---

## Starting point (2026-12-06)

The owner wants a web-based interior design tool in the spirit of SketchUp, Floorplanner and Homestyler, where the
**2D floor plan is the main workspace** and most furniture placing happens. Interior elevations and sections update
live as the plan changes; a reflected ceiling plan (RCP) and a site plan are optional views. When the 2D work is
done, a 3D toggle (three.js) shows the result, with zoom, WASD to move and Q/E to turn.

The full plan agreed in the first conversation — model, views, stack, folder layout, milestones, risks — is
summarised in the decisions below; the milestone list is D-017.

## Owner's context (2026-12-06)

Facts, not decisions.

- **Uses, in order:** laying out furniture in existing rooms (first a study / workroom), and later designing a
  house of the owner's own. A separate private repo records the owner's taste for that house.
- **Devices:** several computers and an iPad with Apple Pencil.
- **How the owner works:** usually through a remote-control session from another device, so a file on the build
  PC doesn't reach them on its own; screenshots and links are sent into the session.
- **Drawing background:** the owner thinks in architectural drawing types (plan, elevation, section, RCP, site plan).

- **M0 check (2026-12-06):** passed on the owner's devices. The iPad reports the Apple Pencil as a pen and a finger
  as touch, and the page doesn't scroll or zoom while drawing in the canvas.

- **M1a check (2026-12-06):** passed on the owner's devices, including saving to and opening from the cloud folder
  on Windows and the iPad.

- **M1b check (2026-12-06):** passed on the owner's devices: rooms, doors and windows, tracing (HEIC photos too),
  layers (hidden layers survive save and open on the other device) and moving room labels. Tapping a locked wall
  offers no way to unlock it (only picking the Wall tool does); the owner is fine with that.

- **M2 round 1 check (2026-12-07):** passed on the owner's devices, with the fixes D-048 to D-052. The owner asked
  for a way to see a piece standing under a desk, which the desk top hides (D-053).

- **M2 round 2a check (2026-12-12):** sketched shapes came out different from what was drawn, and the card
  after a sketch was confusing (what "Top on legs", "Block" and "Slab" meant). Sketching was removed (D-061). The
  owner sketches furniture on the iPad with the Pencil, in changing perspectives.

- **M2 check (2026-12-12):** the hatching of a piece under a desk (D-053) works for the owner. M2 is done: the
  catalogue and placing (round 1), what a desk hides (D-053); sketching was removed (D-061). Next is M3 (D-063).

- **M3 round 1 check (2026-12-12):** passed on the owner's devices: "Everything works", and the owner likes the
  elevations. Next is M3 round 2, sections and dimensions (D-085).

## Open questions

- **M3, elevations and sections (D-063).** Talked through on 2026-12-12 (D-064 to D-085). Round 1 (interior
  elevations beside the plan, with D-086 to D-094) is built and passed the owner's check the same day. Round 2 is
  split (D-095): 2a (dimensions, furniture heights, dragging in the pane, the full-screen fit; D-095 to D-104) was
  planned and built the same day and is waiting for the owner's try on a computer and the iPad. 2b (sections: the
  Section tool and lines, D-067 to D-069, file format 6; cut furniture, D-084) is planned in its own conversation
  after that.
  - Two details of the 2a build, not yet confirmed by the owner: a piece standing against the right-hand wall has its
    furniture heights beside its left edge (beside its right edge they would sit on the black cut wall), and heights
    that would fall on top of one another (the monitor and the chair in front of it) stand further out. A furniture
    height runs to Lift + Height, as Properties shows it.
  - Also in the build: a piece slid in an elevation stops at the room's side walls, and a hung piece stops at the
    floor and the ceiling.
- **Furniture designer.** The owner wants to "elaborate" custom pieces, i.e. design the furniture itself (legs,
  drawers, shelves, doors, cushions…), not only extrude an outline (D-039). Timing settled by D-036 and D-063 (its
  own milestone after M3, on M2's kit of parts); sketching on it is free (D-062); its scope, and product-like detail
  (D-034), get their own session. Raised on 2026-12-12, not yet agreed: the piece is built from the kit's parts with
  exact sizes; its front, side and top views, sections and dimensions are drawn from the parts; a finished piece
  joins the catalogue.
- **Forma** (github.com/wrong-nebula/forma, reviewed 2026-12-06): a Rust/WebAssembly solid-modelling engine built
  for AI agents (booleans, bevels, lofts, cross-sections, STEP/glTF export). Could help the furniture designer and
  sections through furniture. Review: no malicious code found in the npm package `forma-3d` (no dependencies, no
  install scripts, built by CI from source) or its JS wrapper, and the WASM engine has zero imports (it cannot reach
  anything in a browser); but the project was 4 days old with one maintainer, and it is GPL-3.0, so including it
  would make this app GPL too. Left open: revisit in the furniture-designer conversation; settle the GPL question
  first; if used, pin an exact version and host the `.wasm` ourselves with a checked hash, and don't use its
  "agent, fetch this setup doc" or unpinned `npx -y` MCP setup.
- **Licence for this repo.** None yet, so by default all rights are reserved even though the code is public.

## Decision log

D-001 · 2026-12-06 · Talk before build: no build until a plain-language conversation settles what and why; each choice is raised as a question with a recommendation and its reasoning. — The owner's first principle across projects.

D-002 · 2026-12-06 · Keep this decision log in `docs/DESIGN.md`, one line per decision, append-only. — The reasoning stays readable later; same convention as the owner's other projects.

D-003 · 2026-12-06 · Purpose: existing rooms first (one floor, furniture layout), the owner's own house later. Every element carries a level id and project files carry a schema version from v1, so floors, a site and exterior views can be added without breaking old files. — Existing rooms are the near-term need; the house is years away, but files made now should still open then.

D-004 · 2026-12-06 · One model, many drawings: everything is stored once as numbers (integer mm); plan, elevations, sections, RCP, site plan and 3D are generated from it and never edited separately. — The views can't disagree, and elevations and sections update live for free.

D-005 · 2026-12-06 · The 2D floor plan is the main workspace. Elevations and sections open in a split view beside it and update live; RCP and site plan are optional views; 3D is a toggle used after the 2D work. — The owner's brief.

D-006 · 2026-12-06 · Furniture is low-poly geometry built in code with editable sizes, not limited to boxes and cylinders (tapered legs, cushions, turned and extruded shapes). Plan symbols and elevation drawings are derived from the same mesh as vector line drawings with hidden lines removed. — One definition keeps every view consistent; the owner is fine with low poly; vector lines stay crisp and printable.

D-007 · 2026-12-06 · Toolchain: Node.js LTS (26.13.1 installed on the build PC), Vite, TypeScript, React for the panels, SVG for 2D drawings, three.js for 3D, Vitest for tests. — Type checking and tests catch geometry mistakes as the app grows to many thousands of lines.

D-008 · 2026-12-06 · Hosting: a free public site on GitHub Pages from the public repo `exemplary-tin/design`. Only the app's code is public: project files, plan images and personal details never go in the repo, and commits use the GitHub noreply address. — The owner wants to use it from several computers and an iPad; Pages is free for public repos.

D-009 · 2026-12-06 · Touch from the start: mouse, finger and Apple Pencil go through one input layer (Pointer Events); a later milestone polishes the iPad side. — Adding touch afterwards would mean reworking the editor.

D-010 · 2026-12-06 · Projects travel as `.json` files the owner saves in their own synced cloud folder (iCloud Drive, Google Drive, OneDrive); browser autosave is only a safety net. No accounts, no server. — Free and private, plain files; browsers (Safari especially) may clear their storage.

D-011 · 2026-12-06 · Existing rooms come in two ways: typed tape measurements, and tracing over an imported floor-plan image whose scale is set by two points of known distance. — Floor plans of Korean apartments are easy to find, and tracing is the fastest way in.

D-012 · 2026-12-06 · Keys: in 2D, WASD pans and Q/E rotate the selected item by 15° (Shift: 90°); in 3D, WASD moves and Q/E turns the camera. — Plans stay north-up, so turning furniture is the common action.

D-013 · 2026-12-06 · Plan style: an architectural black-and-white drawing by default, with a presentation toggle that tints floors by finish and furniture by material. — A drawing that can be printed or handed to an architect, plus Floorplanner-style readability when wanted.

D-014 · 2026-12-06 · 3D look: as realistic as possible — PBR textures, HDRI sky light, sun with soft shadows, ambient occlusion, tone mapping and a progressive path-traced Render button — with quality presets for the iPad. The owner chose this over the recommended lighter "clean model" look. — The owner's choice; it comes at M4, after the 2D core, so it doesn't slow the plan work.

D-015 · 2026-12-06 · The first furniture catalogue is for a study / workroom. — The first room the owner wants to lay out.

D-016 · 2026-12-06 · Walls can be drawn by their centre line or their inside face. Room labels show net floor area in m² and 평 (1평 = 400/121 m²), with an option for centre-line area. UI in English, lengths in mm. — 평면도 dimensions are to centre lines while a tape measure gives inside faces (안목); net area is what furniture gets, centre-line area matches a listing's 전용면적.

D-017 · 2026-12-06 · Milestones: M0 setup; M1a drawing walls; M1b rooms, openings and tracing; M2 furniture and the study catalogue; M3 elevations and sections; M4 realistic 3D; M5 RCP and site plan; M6 export and polish. Each step is deployed and the owner tries it on a computer and the iPad before the next one starts. — Small steps the owner can test; 3D waits so it doesn't slow the 2D core.

D-018 · 2026-12-06 · Freehand notes: a separate markup layer for notes, arrows and circles drawn with the Pencil, a finger or the mouse. Note strokes never become walls or furniture. Comes in M1b. — Useful while tracing an existing room, to mark sockets, radiators or things to measure.

D-019 · 2026-12-06 · Furniture can be sketched with the Pencil. A sketch is cleaned into a shape — straight lines, rectangles, L-shapes and other polygons with square corners, circles, ellipses, arcs and smooth curves — and becomes either (a) a custom piece: the outline made solid to a given height, lifted off the floor if needed, with a material, shown in plan, elevations, sections and 3D like any furniture; or (b) a catalogue search that suggests pieces matching the sketch's size and shape. Comes in M2. Extends D-006: furniture is no longer only catalogue items built in code. — The owner's idea: faster layout, and odd shapes the catalogue doesn't have (an L-shaped built-in desk, a round rug).

D-020 · 2026-12-06 · One Snap switch in the toolbar controls everything drawn. ON: walls lock to the grid, to 0/45/90° and to other walls; furniture sketches and notes are cleaned into shapes. OFF: everything keeps what was drawn (lightly smoothed), but a wall that ends close to another still joins it. Holding Alt on a keyboard switches snapping off while held. — One switch is simple to remember on the iPad; without the join, a gap too small to see would stop a room being recognised.

D-021 · 2026-12-06 · Drawing walls: tap (or click) each corner, or press-drag-lift to draw one wall — every release places the next corner. Tapping the first corner closes the room; ending on an existing wall or corner joins it and ends the chain; Done, Enter, Esc or a double-tap end it too. Typing a length while drawing sets the wall to that length along the pointer's direction, and the preview adjusts as you type; a length field in the settings bar does the same on the iPad. A whole chain is one undo step. — The owner's choice, with typed lengths added; tapping suits a mouse, dragging suits a Pencil without hover, and both follow one rule.

D-022 · 2026-12-06 · Pace for M1a: steps 2 and 3 (drawing walls; clean corners, T-junctions and wall properties) are built and tried together, then steps 4 and 5 together. Supersedes D-017's "every step" cadence for M1a. — Step 2 alone would show overlapping ends at every corner, not worth trying on its own.

D-023 · 2026-12-06 · Editing a wall's length moves the wall's end; walls joined there slide with it and keep their angles (a side wall stays upright when a room gets wider), the walls beyond them stretch, and a wall continuing in a straight line just stretches. — Built in M1a step 3 as a proposal and confirmed by the owner ("this is the intended behavior"); keeping right angles is what a room edit usually means.

D-024 · 2026-12-06 · Opening the app brings back the last drawing from that browser automatically, with a notice offering "New project", and the view fits it. — The owner's choice: land where you left off, nothing to click each time; the real copies are the project files (D-010).

D-025 · 2026-12-06 · In the Select tool, dragging on empty paper with a mouse or the Pencil draws a selection box: dragged rightwards it selects the walls inside it, leftwards the walls it touches; Shift adds. A finger on empty paper moves the view; middle-drag, Space+drag, WASD and the wheel move it on a computer. — The owner's choice; the convention of SketchUp and CAD tools, and on the iPad it keeps one-finger panning.

D-026 · 2026-12-06 · Each browser keeps one autosaved drawing (the current one) as a safety net; all projects live as files in the owner's cloud folder. — The owner's choice: one place to look for projects, nothing to tidy up in the app, and no per-device lists drifting apart from the files.

D-027 · 2026-12-06 · Automatic dimensions: each room shows its clear inside sizes (the tape-measure sizes that matter for furniture). The outside dimensions of an architectural drawing can be switched on when wanted; a dimension tool adds any others. — The owner's choice; laying out furniture is the first use (D-003).

D-028 · 2026-12-06 · Tracing (D-011) imports PNG or JPG. HEIC photos and PDF floor plans are converted to PNG or JPG on import (a PDF page is chosen when there are several). The image is stored inside the project file, downscaled to at most 4096 px on its long side. PDF.js (Apache-2.0) reads PDFs; HEIC uses the browser's own decoder where it has one (Safari on the iPad and Mac) and otherwise libheif-js (LGPL-3.0), loaded only when needed as a separate file, which does not change this app's licence. — The owner's choice; iPad photos are HEIC and apartment brochures are often PDFs.

D-029 · 2026-12-06 · The room-name list offers English names (Living room, Bedroom, Study, Kitchen, Bathroom, Entrance, Balcony, Dressing room, Utility room); any name can be typed, in any language. — The owner's choice; matches the English interface.

D-030 · 2026-12-06 · Pace for M1b: built and tried in one round. Supersedes D-017's "every step" cadence for M1b. — The owner's choice.

D-031 · 2026-12-06 · No snapping to the lines in the plan image. — The owner's choice, after learning what the plan-image tools already do (Set scale with straighten, Move, Opacity, Show, Lock).

D-032 · 2026-12-06 · Layers: fixed layers by kind of thing — Plan image; Walls, rooms and columns; Doors and windows; Furniture (from M2); Dimensions; Notes; Grid. Each has an eye (show or hide) and a lock (still visible, but it can't be selected or changed, and taps pass through it). One Layers panel replaces the Show menu and the Plan image panel. What is hidden and locked is saved in the project file and is not an undo step. Drawing still snaps to a locked layer but not to a hidden one. No separate one-tap switch for the plan image. — The owner's choice: work on the plan image or on the design without disturbing the other, and in M2 keep the walls safe while arranging furniture. Layers the owner makes up ("Existing", "Option A") wait for the house's design options.

D-033 · 2026-12-06 · The first catalogue (D-015): straight desk, L-shaped corner desk, office chair, side chair, reading armchair, open bookcase, cabinet with doors (low or tall), drawer unit, wall shelf, side table, floor lamp, rug (rectangular or round), monitor, desk lamp, computers (a tower and a laptop) and a console for storage. Generic pieces with typical sizes, all editable, not real products. The owner's own desk (two sides at 120°, roughly triangular, with a curved cut-out to sit in) will be sketched as a custom piece. — The owner's choice: the suggested starter set plus what is planned for the study.

D-034 · 2026-12-06 · Furniture detail: "real parts" — each piece is built from the parts a real one has (tops, legs, panels, drawer fronts with handles; seat, back, arms and five-star base; cushions with rounded edges; slight bevels on visible edges). Smart sizing: when a piece is resized its parts behave like the real thing (legs keep their thickness at the corners, a taller bookcase gets more shelves, a wider cabinet a second door). Product-like detail (curved shells, mesh, stitching) comes later, with the furniture designer. Extends D-006. — The owner's choice.

D-035 · 2026-12-06 · Sketch to furniture (refines D-019): after a sketch, one card shows the catalogue pieces that match it (by outline kind — rectangle, L, round, other — then by size) and "Custom piece". A chosen catalogue piece takes the sketch's size and is turned along its long side. A catalogue panel with categories and a name search is the other way in. — The owner's choice.

D-036 · 2026-12-06 · The furniture designer is its own milestone after M3, talked through in depth in a later session. M2 builds every catalogue piece from a shared kit of parts stored as data (a list of parts with sizes and places), not one-off code per piece, so the designer can edit pieces later and any catalogue piece can be a starting point. Forma stays an open question until then. — The owner's choice; designing a piece needs the front and side views M3 builds.

D-037 · 2026-12-06 · Room labels can be moved: drag a label in Select (mouse, Pencil or finger — a finger on a label drags it rather than moving the view). The label keeps its place relative to the room, so it travels when the room is moved or resized; an edit that would leave it outside the room puts it back in the automatic spot, and the Room panel can reset it. — The owner's choice; the automatic spot isn't always where the owner wants the label.

D-038 · 2026-12-06 · Sketch clean-up for furniture keeps any angle in steps of 15° (so 120° sides stay 120°, right angles stay 90°) and recognises circular arcs; afterwards corners can be dragged and side lengths and arc radii typed. Extends D-019 and D-020. — The owner's own desk has 120° sides and a curved cut-out.

D-039 · 2026-12-06 · A custom piece (D-019) is one of three kinds: Top on legs (desks and tables: a top at a height, legs at the corners that can be moved or removed), Block (solid from the floor, or lifted, to a height: built-ins) or Slab (thin and lifted: a wall shelf). Refines D-019's "outline made solid to a height". — The owner's choice; a solid block from the floor looks wrong for a desk in elevations and 3D.

D-040 · 2026-12-06 · Placing furniture: a piece dragged within about 150 mm of a wall turns its back to the wall and sits flush (not with Snap off or Alt held). Pieces may overlap (a chair under a desk, a rug under everything). Small things dropped on a piece (a monitor on a desk) sit on its top and move with it. — The owner's choice.

D-041 · 2026-12-06 · Materials in M2 are a short list (light wood, dark wood, white, black, metal, a few fabric colours) that tints the presentation view (D-013); M4 turns them into real textures. — The owner's choice.

D-042 · 2026-12-06 · Pace: room labels first (a small M1b addition), tried together with the layers; then M2 in two rounds — (1) the catalogue panel, the starter pieces, placing, snapping, moving, turning, resizing and materials; (2) sketching (15° angles, arcs, the matches card, custom pieces). Each is tried by the owner before the next starts. — The owner's choice; round 1 gives real pieces to arrange quickly and round 2 builds on them.

D-043 · 2026-12-06 · The Furniture tool (key P) opens the catalogue panel on the left (categories and a name search). Tap a piece, then tap the plan to place one; the new piece is selected. While nothing is picked, the tool selects, moves, turns and resizes furniture only, so walls can't be grabbed by accident; the Select tool can do the same. — Recommended in the M2 round 1 plan; approved by the owner.

D-044 · 2026-12-06 · Furniture is drawn in plan as a true top view of its parts: higher parts cover lower ones (a chair tucked under a desk disappears under the top; its back above the desk shows). A piece lifted entirely above the 1.2 m cut plane (a wall shelf) is dashed, like a high window. — Recommended in the M2 round 1 plan; approved by the owner.

D-045 · 2026-12-06 · Each piece has up to three material slots (main, frame, fabric), labelled per piece (e.g. a desk's top and legs). The Drawing / Presentation switch (D-013) sits at the top of the Layers panel and is saved with the drawing. — Recommended in the M2 round 1 plan; approved by the owner.

D-046 · 2026-12-06 · Q and E turn the selected furniture or column by 15° (Shift: 90°), with buttons in the Properties panel for the iPad. Duplicate (Ctrl+D or a button) puts a copy beside the piece. — Recommended in the M2 round 1 plan (D-012 says "the selected item"); approved by the owner.

D-047 · 2026-12-06 · The Furniture tool's key is P ("piece"), because F already fits the view. — Recommended in the M2 round 1 plan; approved by the owner.

D-048 · 2026-12-06 · Deleting a piece of furniture also deletes what sits on it (a desk takes its monitor and laptop along), as moving, turning and copying already take them along; Undo brings them back. — The owner's choice: after Ctrl+D, deleting the copy left its monitor and laptop behind.

D-049 · 2026-12-06 · Furniture snaps to a wall within about 12 screen pixels, never more than 100 mm, so zoomed in a piece can stand a little off the wall (supersedes D-040's "about 150 mm"). — The owner found the snap a bit aggressive; walls, doors and corners already snap by screen distance.

D-050 · 2026-12-06 · A piece being moved keeps its angle: it goes flush against a wall only when it is square to it (back, front or side to the wall), so a chair turned 30° stays where it is put and a desk set end-on to a wall stays end-on. Pieces put down from the catalogue still turn their backs to the wall (D-040). — The owner's choice; the snap was turning pieces that had been angled on purpose.

D-051 · 2026-12-06 · A small piece standing on the floor (or lifted by hand) under a desk or table stays at its height while it is moved about under that same piece; it sits on a piece again only when it is moved onto it from outside. So Lift 0 puts a computer tower under a desk for good, and a monitor dragged off a desk and back on still lands on top. — The owner's choice; moving a tower set under a desk made it hop back on top.

D-052 · 2026-12-06 · Tapping a selected piece of furniture again (without moving it) selects the next piece under that spot (the desk, then the tower under it, then back to the desk). A selected piece hidden under another is the one a press there grabs, so it can be dragged. — The owner's choice; a piece hidden under a desk top could not be picked on the iPad.

D-053 · 2026-12-12 · What a desk hides shows through in plan (refines D-044): a piece lower than the top of another piece that covers it (a tower, a drawer unit or a stool under a desk) is drawn where it is covered as its own top view in grey lines with a light grey 45° hatch, the lines about 6 screen pixels apart at any zoom, over the covering piece but under anything standing on it (a monitor stays clean). Not hatched: a chair whose back rises above the desk, a rug, a piece under what sits on it (a desk under its monitor); a piece above the cut plane covers nothing. Two pieces overlapping by mistake show the lower one hatched where they clash. The same grey in both styles, always shown; a switch to hide it can come with export (M6). — The owner's choice (panel B of the mock-up). Dashes already mean "above the cut plane", and heavy hatching would read as cut material.

D-054 · 2026-12-12 · Sketching furniture (D-019) starts from a "Sketch" tile at the top of the catalogue panel (Furniture tool, P). While it is picked, the Pencil or the mouse sketches and a finger moves the view; it stays picked for the next sketch until a catalogue piece is picked, the tile is tapped again or Esc is pressed. — Recommended in the M2 round 2 plan; approved by the owner. Sketching is another way to get furniture, so it sits beside the catalogue; a separate tool is one more to learn, and a Pencil drag on empty paper already draws a selection box (D-025).

D-055 · 2026-12-12 · One stroke per piece: lifting the Pencil (or the mouse button) ends the sketch and the card appears; a stroke that stops short of its start is closed with a straight side. — Recommended in the M2 round 2 plan; approved by the owner. Several strokes would mean guessing which ends join, and an extra tap every time.

D-056 · 2026-12-12 · With Snap on, a sketch is tidied further than D-038: side lengths are rounded to 10 mm, a side drawn near a wall goes flush against it (within the furniture snap's reach, D-049), and the 15° steps are counted from the page. With Snap off or Alt held, none of this happens (D-020). — Recommended in the M2 round 2 plan; approved by the owner.

D-057 · 2026-12-12 · The card after a sketch offers up to four matching catalogue pieces (D-035), each with its thumbnail and the size it would get (within that piece's own limits), then Top on legs, Block and Slab (D-039), then Cancel, which removes the sketch. One tap places the piece, selected, as one undo step. Starting sizes, all editable: Top on legs 740 mm high with a 25 mm top and 50 mm square legs under each outer corner (four under a round top); Block from the floor, 740 mm high; Slab 25 mm thick at 1400 mm, like the wall shelf, so drawn dashed. — Recommended in the M2 round 2 plan; approved by the owner.

D-058 · 2026-12-12 · Editing a custom piece: when it is selected its corners show as dots to drag (15° steps and 10 mm with Snap on); its legs are small squares to drag, a tapped leg goes with Delete, and "Legs at the corners" puts them back; a tapped side takes a typed length (the corner nearer the tap moves, the next side slides keeping its angle and the one after stretches, as walls do, D-023); a tapped arc takes a typed radius (its ends stay put). Adding or removing corners, and turning a side into an arc, wait for the furniture designer (D-036). — Recommended in the M2 round 2 plan; approved by the owner.

D-059 · 2026-12-12 · No "My pieces" library in M2: a custom piece lives in its project file, and Duplicate copies it within the project. A library shared across projects needs a file in the owner's cloud folder (D-010) and is designed with the furniture designer. — Recommended in the M2 round 2 plan; approved by the owner.

D-060 · 2026-12-12 · Pace: M2 round 2 in two parts, each tried by the owner before the next: 2a — sketching, the clean-up, the card, and placing catalogue or custom pieces with their default legs; 2b — editing a custom piece (D-058). Showing what's under a desk (D-053) is built first, as its own small step, and tried with 2a. Supersedes D-042's single round 2. — Recommended in the M2 round 2 plan; approved by the owner ("I'll check after the build"). The riskiest part is whether a sketch on the iPad comes out as meant, so that is tried before editing is built on it.

D-061 · 2026-12-12 · Sketching furniture is removed: the Sketch tile, the clean-up of a sketch, the card after it and the matching of catalogue pieces go, and round 2b (editing a custom piece) is dropped. Custom pieces already saved still open, draw and can change kind (file format 5 stays); what becomes of them is settled with the furniture design page. Supersedes D-035, D-038 and D-054 to D-058, and D-019, D-020 and D-060 where they concern sketching furniture. — The owner's choice after trying round 2a: shapes came out different from what was drawn and the card was confusing. A sketch leaves out depth, sizes and hidden parts, so a piece guessed from one can't be exact, and the catalogue already places pieces quickly.

D-062 · 2026-12-12 · On the furniture design page (D-036), sketching is free: drawn with the Pencil on the iPad, in any perspective, and kept as drawn — never turned into a shape or into parts. — The owner's choice. A sketch doesn't hold what a technical drawing needs (depth, sizes, what is hidden), so the drawing is made from it, not converted.

D-063 · 2026-12-12 · Next is M3 (elevations and sections); the furniture design page is talked through meanwhile and built after M3, as D-036 set. — Recommended; agreed by the owner. The page's front and side views and sections use the drawing engine M3 builds, and elevations help the first use, laying out the study.

D-064 · 2026-12-12 · Interior elevations are made automatically, one per direction a room's walls face: every stretch of wall facing the same way is in one drawing, the nearer stretch drawn in front of the farther one. A rectangular room gets four; a room with a step in a wall (a boxed-in pipe shaft) still gets four; an angled wall gets its own elevation, looking square at it. Only walls seen from inside a room get one; any other view is a section (D-067). The pane shows one wall at a time, not the four side by side as a strip (전개도). — Recommended in the M3 conversation; agreed by the owner. One elevation per straight stretch would give a 300 mm step its own narrow drawing; one wall at a time stays readable on the iPad.

D-065 · 2026-12-12 · Picking an elevation: tapping a room in the plan shows its elevations in the pane; ‹ › walk round the room clockwise (north, east, south, west); titles read like "Study · north wall" (plan up is north, D-012). The pane also lists the rooms, for when the Furniture tool is in use. Selecting furniture keeps the pane on the same wall, so moving the desk updates the drawing in view; only picking another room changes it. While the pane is open the plan highlights the wall in view, with an arrow pointing at it from inside the room. No elevation marks on the plan; marks for printing can come with export (M6). — Recommended in the M3 conversation; agreed by the owner. A mark in every room would clutter the plan furniture is laid out on, and the highlight already shows which wall is open.

D-066 · 2026-12-12 · Where a room is bounded by a room divider instead of a wall (an open kitchen, an extended balcony), its elevation on that side looks past the divider and shows the room beyond up to its far wall, as if standing in the room facing that way, but drawn flat (far things keep their true size). — Recommended in the M3 conversation; agreed by the owner. A divider has no wall to draw, and what lies beyond is what one sees there.

D-067 · 2026-12-12 · Sections: a section line placed on the plan is the way to get a view from anywhere (a side view of the desk and the shelf above it), so automatic elevations never move or multiply. A Section tool places it: two taps for the ends, snapping as the dimension tool does, then a tap on one side for the way it looks, with an arrow following the pointer. Straight lines only in M3; a line with a jog can come later if needed. Lines are named A, B, C… automatically and can be renamed; in Select a line and its ends can be dragged, and Flip reverses the way it looks. — Recommended in the M3 conversation; agreed by the owner.

D-068 · 2026-12-12 · A section shows, sideways, only what lies across its line's length, and in depth looks to the far side of the flat: walls hide what is behind them, and what is visible through a doorway is drawn. A depth limit can come later if far things clutter it. — Recommended in the M3 conversation; agreed by the owner. Unlike an elevation, which stays in its room, a section is about how rooms sit together.

D-069 · 2026-12-12 · On the plan a section line has the usual mark: heavy ends, an arrow at each end pointing the way it looks, and its letter. Section lines are on a new "Sections" layer with show and lock (D-032) and are saved in the project, as file format 6 (older files are upgraded when opened). — Recommended in the M3 conversation; agreed by the owner.

D-070 · 2026-12-12 · The elevation pane: closed by default (the plan alone, for drawing and arranging); open, it sits beside the plan, to the right when the screen is wider than tall (a computer, the iPad held sideways) and below it with the iPad upright, starting at half the space with a divider to drag. The catalogue and the Properties panel stay over the plan. A button in the pane makes the drawing fill the screen with the plan hidden, and brings the plan back. Keeps D-005's split view. — Recommended in the M3 conversation; agreed by the owner, who asked whether plan and elevations should be separate screens instead. Side by side is what makes "updates live" useful: sliding the desk under the window and watching whether the monitor covers the glass, typing the shelf's lift and seeing it clear the monitor, while the plan shows which wall is in view. Full screen covers reading a wall in detail on the iPad.

D-071 · 2026-12-12 · An "Elevations" button in the top bar, beside Layers, shows and hides the pane. Its list holds the rooms, then the section lines A, B…; selecting a section line on the plan opens it in the pane. The pane zooms and pans with the plan's gestures (pinch or wheel, a finger or middle-drag), fits the drawing when it opens or the wall changes, and has a Fit button. Each computer and iPad remembers its own pane (open or closed, size, last view); none of it is saved in the project. — Recommended in the M3 conversation; agreed by the owner. Screen layout belongs to the device, not the drawing.

D-072 · 2026-12-12 · An interior elevation shows a piece of furniture, whole, if any part of it lies in the half of the room nearer the wall in view: the office chair at the desk shows in the desk wall's elevation, the reading armchair against the opposite wall doesn't (it shows in that wall's elevation), a table in the middle of the room shows in all four, a rug as a thin band on the floor. A depth line to drag on the plan can come later if a room needs more or less. — Recommended in the M3 conversation; agreed by the owner. A flat drawing shows everything at full size, so a piece at the far side of the room would cover the wall in view.

D-073 · 2026-12-12 · In an elevation doors are drawn closed (the plan shows their swing); windows show their frame and glass and nothing outside (nothing outside is in the model); a doorway with no door shows the room beyond up to its far wall, as a room divider does (D-066). — Recommended in the M3 conversation; agreed by the owner.

D-074 · 2026-12-12 · Elevations and sections use three line weights. Heavy: what the drawing cuts (the side walls at each end, solid black at their real thickness as in the plan; the floor and ceiling lines). Medium: the edges of the wall in view (a corner, a step), the outlines of doors and windows, columns. Fine: what lies inside them and all furniture (door leaves, glass, drawer fronts, handles, shelves), the weight furniture has in plan. — Recommended in the M3 conversation; agreed by the owner. The usual architectural convention: a black-and-white drawing reads in depth without colour.

D-075 · 2026-12-12 · Doors in elevation: the opening's outline, a frame line just inside it and the leaf; a hinged door has the usual swing mark, two dashed lines from the corners on the handle side meeting at the middle of the hinge side; a double door has two leaves and two marks; a sliding door its panels with a line where they overlap; pocket and folding doors a simple figure each. Windows: a frame and the glass, split in the middle into two sashes when wider than 1200 mm, like an apartment's sliding windows. Window types (sliding, casement, fixed) can come later as a window property. — Recommended in the M3 conversation; agreed by the owner. The model knows a window's size and sill, not how it opens.

D-076 · 2026-12-12 · Furniture in elevations and sections is drawn from its parts, as the plan symbol is (D-044, D-006): each part filled white, nearer parts covering farther ones, so the office chair in front of the desk covers part of its legs and drawer unit. Nothing shows through: unlike the plan (D-053), what is hidden stays hidden; a section line between the chair and the desk shows what the chair hides (D-067). — Recommended in the M3 conversation; agreed by the owner. In an elevation pieces hide each other all the time, and hatching all of it would make the drawing unreadable.

D-077 · 2026-12-12 · The plan's layers (D-032) apply to elevations and sections: a hidden layer isn't drawn there (hiding Furniture leaves the bare walls with their doors and windows) and a locked one can't be picked there. The plan image, notes and grid belong to the plan and never appear in them. — Recommended in the M3 conversation; agreed by the owner.

D-078 · 2026-12-12 · Ceiling and floor: an elevation or section draws the floor at 0 and the ceiling at the height of the room's tallest wall, both as heavy lines (a half-height wall shows its top as a line partway up); nothing above the ceiling or below the floor. A ceiling height per room and dropped ceilings (우물천장) come with the ceiling plan (M5); slabs with the house's floors (D-003). — Recommended in the M3 conversation; agreed by the owner. The model knows wall heights but not slab thickness or the space above the ceiling, and a made-up slab would look like a fact.

D-079 · 2026-12-12 · Automatic dimensions on an elevation: along the bottom, the wall's inside width with a chain from corner to each door and window to corner above it (750 | 1500 | 750 for a centred 1500 window on a 3000 wall); up one side, one chain through every height that matters on that wall (floor, each sill and head, ceiling: 900 | 1200 | 300). They follow the Dimensions layer's show switch. — Recommended in the M3 conversation; agreed by the owner. One chain at the side stays readable where one beside every opening would clutter; where the window is decides where the desk can go.

D-080 · 2026-12-12 · Furniture heights on elevations: a switch in the Layers panel beside "Room sizes" and "Outside dimensions", off by default; when on, each piece has a small dimension to its top (the desk's 740), and a lifted piece to its underside too (a wall shelf). No dimensions drawn by hand in elevations in M3; a measuring tape pulled between two points, not saved, can come later if missed. — Recommended in the M3 conversation; agreed by the owner. With every piece labelled one wall gets crowded; a hand-drawn dimension would have to hang on a wall that can move or split.

D-081 · 2026-12-12 · Selection works both ways between plan and elevation: tapping a piece, door or window in an elevation selects it in both, highlighted in both, and opens the Properties panel (type the shelf's lift or the window's sill and watch it move); selecting in the plan highlights it in the elevation. Tapping the same spot again picks the next thing behind it, as in the plan (D-052); tapping the wall or empty space clears the selection. Delete, Q/E, Ctrl+D and Undo act on the selection wherever it was made. — Recommended in the M3 conversation; agreed by the owner.

D-082 · 2026-12-12 · Drawing walls, placing pieces from the catalogue and moving things by dragging stay in the plan in M3. Dragging in an elevation (sliding a piece along the wall, lifting a shelf, raising a sill) is decided after round 1 has been used; typing in Properties covers it until then. — Recommended in the M3 conversation; agreed by the owner. What the owner actually reaches for in an elevation decides which drags are worth building.

D-083 · 2026-12-12 · Elevations and sections follow the plan's Drawing / Presentation switch (D-013, D-045): in Presentation furniture parts are filled with their material colours and glass is pale blue; the rest is as in Drawing. No cast shadows in M3 (they need the sun direction that comes with M4); wall colours and finishes come with M4's materials. — Recommended in the M3 conversation; agreed by the owner.

D-084 · 2026-12-12 · Furniture a section line cuts through: what lies on the viewer's side of the line isn't drawn; where the line passes through a part, its cut face has a heavy outline and a white fill (its material colour in Presentation), never black, which means wall; the rest of the piece beyond the line is drawn as usual. A section through the desk shows its top as a thin 25 × 700 mm band at 740 high. — Recommended in the M3 conversation; agreed by the owner. Drawing pieces whole would leave half a desk standing in front of the cut.

D-085 · 2026-12-12 · Pace for M3: two rounds, each tried on a computer and the iPad before the next (D-017). Round 1, elevations: the drawing engine, automatic interior elevations (D-064 to D-066, D-072, D-073), doors, windows and furniture with the three line weights, ceiling and floor (D-074 to D-078), the pane (D-070, D-071), the wall in view highlighted on the plan (D-065), selection both ways (D-081), layers (D-077) and Presentation colours (D-083); no change of file format. Round 2, sections and dimensions: the Section tool and lines (D-067 to D-069, file format 6), cut furniture (D-084), automatic dimensions and furniture heights (D-079, D-080), fixes from round 1, and whether to drag in an elevation (D-082). — Recommended in the M3 conversation; agreed by the owner. Round 1 proves the drawings are right before dimensions are put on them; until then the Properties panel shows exact numbers.

D-086 · 2026-12-12 · A direction gets its own elevation only when the room's faces looking that way add up to at least 300 mm; shorter slivers left by the plan's corner clean-up still show in the other elevations. Refines D-064. — Recommended in the M3 round 1 plan; approved by the owner.

D-087 · 2026-12-12 · Elevation titles use the eight compass names ("Study · north-east wall") when the wall faces within 1° of one, otherwise its bearing ("Study · wall at 30°"); a room with no name is "Room". — Recommended in the M3 round 1 plan; approved by the owner.

D-088 · 2026-12-12 · The elevation pane opens on the selected room, else the room last shown on that device, else the largest room; with no rooms it says "Draw a room to see its elevations". Changing room keeps the direction when the new room has it. — Recommended in the M3 round 1 plan; approved by the owner.

D-089 · 2026-12-12 · In an elevation a piece sitting on another (a monitor on the desk) shows whenever the piece under it shows; columns in the room are drawn like furniture, floor to ceiling, with medium lines. — Recommended in the M3 round 1 plan; approved by the owner.

D-090 · 2026-12-12 · In the elevation pane every drag pans (mouse, Pencil or finger), two fingers pinch, and a tap selects; nothing is dragged there in round 1 (D-082). — Recommended in the M3 round 1 plan; approved by the owner.

D-091 · 2026-12-12 · A tap in the elevation pane while a drawing tool is in use (Wall, Room, Door and window…) switches the plan to Select so the Properties panel can open; in the Furniture tool, tapping a door or window does the same. — Recommended in the M3 round 1 plan; approved by the owner.

D-092 · 2026-12-12 · With the elevation full screen, the Properties panel opens over the elevation, so a lift can still be typed. — Recommended in the M3 round 1 plan; approved by the owner.

D-093 · 2026-12-12 · Door and window figures in elevation: a door's frame line 40 mm inside the opening; a window frame 50 mm; sliding-door panels overlap 50 mm; folding-door panels about 450 mm wide with a swing mark per pair; a pocket door is one leaf with no mark. Refines D-075. — Recommended in the M3 round 1 plan; approved by the owner.

D-094 · 2026-12-12 · A wall lower than the ceiling in an elevation (a half-height wall) is drawn to its height; what is seen above it waits. — Recommended in the M3 round 1 plan; approved by the owner.

D-095 · 2026-12-12 · Pace for M3 round 2: two parts, each tried on a computer and the iPad before the next (D-017). 2a, on the elevations already in use: dimensions (D-079), furniture heights (D-080), dragging in the elevation pane (D-096) and the full-screen fit (D-098). 2b: sections, meaning the Section tool and lines (D-067 to D-069, file format 6) and cut furniture (D-084), planned in its own conversation after 2a is tried. Supersedes D-085's single round 2. — Recommended in the M3 round 2 conversation; agreed by the owner. 2a helps lay out the study straight away; sections are the largest new piece and reuse 2a's dimension code; problems stay easy to tell apart.

D-096 · 2026-12-12 · Dragging in an elevation (settles D-082): in the Select tool (and in Furniture for pieces), dragging a piece slides it sideways along the wall, live in both views; a hung piece (lifted and not sitting on another piece, like the wall shelf) also moves up and down, changing its Lift; pieces on the floor or sitting on another piece keep their height (the monitor slides along the desk). A window slides sideways and up and down (its sill); a door slides sideways. Dragging on bare wall or empty space pans, a tap selects, one undo step per drag; in drawing tools a drag pans. — Recommended in the M3 round 2 conversation; agreed by the owner. Sliding the desk under the window while watching the monitor against the glass, and lifting the shelf, are what the pane is for (D-070).

D-097 · 2026-12-12 · When the elevation pane opens, closes or is resized, the plan keeps its middle where it was, as built in round 1; a room off to one side can end up partly hidden, and F or Fit brings it back. — The owner's choice, over bringing the room shown in the pane into view.

D-098 · 2026-12-12 · With the elevation full screen and the Properties panel open, the drawing fits into the space left of the panel, so the whole wall stays visible; it fits back to the full width when the panel closes. — Recommended in the M3 round 2 conversation; agreed by the owner. In round 1 the panel covered the right end of the wall.

D-099 · 2026-12-12 · Snapping while sliding in an elevation (Snap on; Alt drags freely): 10 mm steps, and within about 8 px a piece's left edge, right edge or middle snaps to the edges or middle of a door or window on the wall, the room's corners, or another piece's edges, with a thin red guide; up and down in 10 mm steps. — Recommended in the M3 round 2a plan; approved by the owner. "The desk centred under the window" is one drag.

D-100 · 2026-12-12 · An elevation's dimension chains include only the doors and windows on the wall seen square on; one on an angled wall looks narrower there and is dimensioned in that wall's own elevation. Nothing is dimensioned in the room seen past a divider or doorway. — Recommended in the M3 round 2a plan; approved by the owner.

D-101 · 2026-12-12 · An elevation's height chain also includes the top of a wall lower than the ceiling (a half-height wall). — Recommended in the M3 round 2a plan; approved by the owner.

D-102 · 2026-12-12 · Furniture heights (D-080) are drawn beside each piece's right edge, measured from the floor. — Recommended in the M3 round 2a plan; approved by the owner.

D-103 · 2026-12-12 · The Furniture heights switch is saved in the project like "Room inside sizes" (D-032), not as an undo step; older files open with it off, so the file format doesn't change. — Recommended in the M3 round 2a plan; approved by the owner.

D-104 · 2026-12-12 · In full screen the drawing refits beside the Properties panel only while it is as it was fitted; once zoomed or moved, opening Properties leaves it alone. — Recommended in the M3 round 2a plan; approved by the owner.
