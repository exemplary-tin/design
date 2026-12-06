# Third-party software

The app is built with these libraries. Their licences allow use in this project; none of them changes the
licence of this app's own code.

| Library | Version | Licence | Used for | Source |
|---|---|---|---|---|
| React, React DOM | 19.3.1 | MIT | the interface | https://github.com/facebook/react |
| Zustand | 5.1.0 | MIT | editor state | https://github.com/pmndrs/zustand |
| Immer | 11.2.14 | MIT | undo / redo | https://github.com/immerjs/immer |
| nanoid | 6.0.2 | MIT | ids | https://github.com/ai/nanoid |
| browser-fs-access | 0.39.0 | Apache-2.0 | saving and opening files | https://github.com/GoogleChromeLabs/browser-fs-access |
| idb-keyval | 6.3.0 | Apache-2.0 | autosave in the browser | https://github.com/jakearchibald/idb-keyval |
| Valibot | 1.6.0 | MIT | checking opened files | https://github.com/fabian-hiller/valibot |
| polylabel | 2.1.0 | ISC | placing room labels | https://github.com/mapbox/polylabel |
| PDF.js (`pdfjs-dist`) | 6.5.438 | Apache-2.0 | importing PDF floor plans | https://github.com/mozilla/pdf.js |
| libheif-js | 1.23.5 | LGPL-3.0 | importing HEIC photos where the browser can't | https://github.com/catdad-experiments/libheif-js |

## libheif-js (LGPL-3.0)

libheif-js is loaded only when a HEIC photo is imported in a browser that can't read HEIC itself (D-028). It is
shipped unmodified as its own file (`assets/libheif-bundle-*.js` in the built site), separate from the app's code,
so it can be replaced with another build of the library. Its licence text is published with the site at
`licenses/libheif-js-LICENSE.txt`; its source is at the link above (version 1.23.5).

PDF.js's licence text is published at `licenses/pdfjs-LICENSE.txt`.
