/**
 * Importing a floor-plan picture to trace (D-011, D-028). PNG and JPG are read directly; HEIC photos
 * and PDF floor plans are converted. The result is a PNG (drawings) or JPEG (photos) data URL, at
 * most 4096 px on its long side, to be stored inside the project file.
 */
export const MAX_SIDE = 4096

export interface ImportedImage {
  src: string
  pxWidth: number
  pxHeight: number
  fileName: string
}

/** Asks which page of a multi-page PDF to use (1-based), or null to cancel. */
export type PagePicker = (pageCount: number) => Promise<number | null>

export type ImportKind = 'pdf' | 'heic' | 'image'

export function importKind(file: { name: string; type: string }): ImportKind {
  const name = file.name.toLowerCase()
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (/image\/hei[cf]/.test(file.type) || /\.hei[cf]$/.test(name)) return 'heic'
  return 'image'
}

export class ImportError extends Error {}

export async function importPlanImage(file: File, pickPage: PagePicker): Promise<ImportedImage | null> {
  const kind = importKind(file)
  let canvas: HTMLCanvasElement
  if (kind === 'pdf') {
    const c = await renderPdf(file, pickPage)
    if (!c) return null
    canvas = c
  } else if (kind === 'heic') {
    canvas = await decodeHeic(file)
  } else {
    canvas = toCanvas(await loadBitmap(file))
  }
  // Line drawings (PNG sources, PDFs) stay PNG; photos become JPEG. A huge PNG falls back to JPEG.
  const preferPng = kind === 'pdf' || file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')
  let src = preferPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)
  if (preferPng && src.length > 6_000_000) src = canvas.toDataURL('image/jpeg', 0.9)
  return { src, pxWidth: canvas.width, pxHeight: canvas.height, fileName: file.name }
}

/** Draws any image source onto a canvas no larger than MAX_SIDE on its long side, on white. */
function toCanvas(source: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const k = Math.min(1, MAX_SIDE / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * k))
  canvas.height = Math.max(1, Math.round(source.height * k))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file)
  } catch {
    // Some browsers can't make a bitmap from every file: try an <img>.
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.decoding = 'async'
      img.src = url
      await img.decode()
      return img
    } catch {
      throw new ImportError("This picture couldn't be read. Use a PNG, JPG, HEIC or PDF file.")
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

async function decodeHeic(file: File): Promise<HTMLCanvasElement> {
  // Safari (iPad, Mac) reads HEIC itself.
  try {
    return toCanvas(await createImageBitmap(file))
  } catch {
    // Other browsers: decode with libheif (loaded only now).
  }
  try {
    const mod = await import('libheif-js/libheif-wasm/libheif-bundle.mjs')
    const lib = await mod.default()
    const images = new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()))
    const image = images[0]
    if (!image) throw new Error('no image')
    const w = image.get_width()
    const h = image.get_height()
    const data = new ImageData(w, h)
    await new Promise<void>((resolve, reject) => image.display(data, (r) => (r ? resolve() : reject(new Error('decode failed')))))
    const full = document.createElement('canvas')
    full.width = w
    full.height = h
    full.getContext('2d')!.putImageData(data, 0, 0)
    image.free?.()
    return toCanvas(full)
  } catch {
    throw new ImportError("This HEIC photo couldn't be read. Try exporting it as JPG.")
  }
}

async function renderPdf(file: File, pickPage: PagePicker): Promise<HTMLCanvasElement | null> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  let doc
  try {
    doc = await task.promise
  } catch {
    throw new ImportError("This PDF couldn't be read.")
  }
  try {
    const pageNo = doc.numPages > 1 ? await pickPage(doc.numPages) : 1
    if (!pageNo) return null
    const page = await doc.getPage(pageNo)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(MAX_SIDE / base.width, MAX_SIDE / base.height, 6)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    return canvas
  } finally {
    void task.destroy()
  }
}
