/** Turns whatever the user adds into something the puzzle can use. */

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })
const pen = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!

export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.onerror = () => fail(new Error('image'))
    img.src = url
  })
}

/** Reads a picture file, reduced so that its longest side is at most `max`. */
export async function fromFile(file: Blob, max: number): Promise<ImageData> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    // SVG files without a size report 0
    const w = img.naturalWidth || max, h = img.naturalHeight || max
    const k = Math.min(1, max / Math.max(w, h))
    const c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
    pen(c).drawImage(img, 0, 0, c.width, c.height)
    return pen(c).getImageData(0, 0, c.width, c.height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Draws on a square canvas of 800 × 800. */
export function sketch(draw: (g: CanvasRenderingContext2D) => void): ImageData {
  const c = canvas(800, 800)
  draw(pen(c))
  return pen(c).getImageData(0, 0, 800, 800)
}

export type Picture = { url: string; w: number; h: number }

/** Trims the transparent borders, so that the picture fills its place. */
export function trim(d: ImageData): Picture {
  let x0 = d.width, y0 = d.height, x1 = -1, y1 = -1
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (d.data[(y * d.width + x) * 4 + 3] > 8) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  if (x1 < 0) throw new Error('empty image')
  const c = canvas(x1 - x0 + 1, y1 - y0 + 1)
  pen(c).putImageData(d, -x0, -y0)
  return { url: c.toDataURL('image/png'), w: c.width, h: c.height }
}

const known = new Map<string, Picture>()

/** An emoji as a picture. */
export function fromText(text: string): Picture {
  const old = known.get(text)
  if (old) return old
  const font = 'bold 300px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'
  const probe = pen(canvas(1, 1))
  probe.font = font
  const c = canvas(Math.ceil(probe.measureText(text).width) + 160, 460), g = pen(c)
  g.font = font
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, c.width / 2, c.height / 2)
  const picture = trim(g.getImageData(0, 0, c.width, c.height))
  known.set(text, picture)
  return picture
}
