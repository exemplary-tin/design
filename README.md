# Design

A browser-based interior design tool where the **floor plan comes first**. Interior elevations and sections update
live as the plan changes; a reflected ceiling plan and a site plan are optional; a realistic 3D view (three.js)
comes after the 2D work. Works with a mouse, a finger or an Apple Pencil.

**Try it:** https://exemplary-tin.github.io/design/

Status: M1 (floor plan: walls, rooms, doors and windows, tracing, dimensions, notes). Decisions and the milestone plan are in [`docs/DESIGN.md`](docs/DESIGN.md).

## Run locally

Needs Node.js 26 or later.

```sh
npm install
npm run dev      # http://localhost:5173/design/
npm test         # unit tests
npm run build    # production build into dist/
```

Projects are saved as `.json` files on your own device or cloud folder; nothing is stored on a server.

Third-party libraries and their licences: [`NOTICES.md`](NOTICES.md).
