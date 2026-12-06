/** libheif-js (LGPL-3.0), loaded only when a HEIC photo can't be read by the browser itself (D-028). */
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface HeifImage {
    get_width(): number
    get_height(): number
    display(target: ImageData, done: (result: ImageData | null) => void): void
    free?(): void
  }
  interface LibHeif {
    HeifDecoder: new () => { decode(data: Uint8Array): HeifImage[] }
  }
  const factory: (options?: object) => LibHeif | Promise<LibHeif>
  export default factory
}
