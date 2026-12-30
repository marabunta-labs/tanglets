import { loadImage } from './images.ts'
import { INK } from './draw.ts'
import { toSvg, type Sheet } from './sheet.ts'
import type { Pt } from './tangle.ts'

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const px = (mm: number, dpi: number) => Math.round((mm / 25.4) * dpi)

export const exportSvg = (s: Sheet, name: string) => download(new Blob([toSvg(s)], { type: 'image/svg+xml' }), `${name}.svg`)

/** 300 dpi, what printers ask for. */
export async function exportPng(s: Sheet, name: string) {
  const url = URL.createObjectURL(new Blob([toSvg(s)], { type: 'image/svg+xml' }))
  try {
    const img = await loadImage(url)
    const c = Object.assign(document.createElement('canvas'), { width: px(s.w, 300), height: px(s.h, 300) })
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    download(await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('png'))), 'image/png')), `${name}.png`)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The outline of a thick line. The PDF viewer of macOS leaves notches in lines this thick with many points, but not in shapes. */
const outline = (path: Pt[], width: number) => [1, -1].flatMap((side) => {
  const edge = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], k = (side * width) / 2 / (Math.hypot(b.x - a.x, b.y - a.y) || 1); return { x: p.x - (b.y - a.y) * k, y: p.y + (b.x - a.x) * k } })
  return side > 0 ? edge : edge.reverse()
})

/** One sheet per page. Ropes stay as shapes, so they print sharp at any size. */
export async function exportPdf(sheets: Sheet[], name: string) {
  const { jsPDF } = await import('jspdf')
  const side = (s: Sheet) => (s.w > s.h ? 'landscape' : 'portrait')
  const pdf = new jsPDF({ unit: 'mm', format: [sheets[0].w, sheets[0].h], orientation: side(sheets[0]), compress: true })
  const fill = (paths: Pt[][], color: string) => {
    pdf.setFillColor(color)
    for (const p of paths) pdf.lines(p.slice(1).map((q, k) => [q.x - p[k].x, q.y - p[k].y]), p[0].x, p[0].y, [1, 1], 'F', true)
  }
  sheets.forEach((s, page) => {
    if (page) pdf.addPage([s.w, s.h], side(s))
    pdf.setLineJoin('round')
    for (const i of s.items) {
      if (i.t === 'lines' && i.butt) fill(i.paths.map((p) => outline(p, i.width)), i.color)
      else if (i.t === 'lines') {
        pdf.setDrawColor(i.color).setLineWidth(i.width).setLineCap('round')
        for (const p of i.paths) pdf.lines(p.slice(1).map((q, k) => [q.x - p[k].x, q.y - p[k].y]), p[0].x, p[0].y)
      } else if (i.t === 'fill') fill(i.paths, i.color)
      else if (i.t === 'image') {
        pdf.saveGraphicsState().setGState(pdf.GState({ opacity: i.opacity }))
        pdf.addImage(i.url, 'PNG', i.x, i.y, i.w, i.h, undefined, 'FAST')
        pdf.restoreGraphicsState()
      } else {
        // as a picture, because the PDF built-in fonts lack emojis and many alphabets
        const c = document.createElement('canvas'), g = c.getContext('2d')!, k = 24 // pixels per mm
        const font = `${i.bold ? '700 ' : ''}${i.size * k}px Arial, Helvetica, sans-serif`
        g.font = font
        c.width = Math.ceil(g.measureText(i.text).width) + 8
        c.height = Math.ceil(i.size * k * 1.5)
        g.font = font
        g.textBaseline = 'middle'
        g.fillStyle = i.color ?? INK
        g.fillText(i.text, 4, c.height / 2)
        pdf.addImage(c.toDataURL('image/png'), 'PNG', i.x - c.width / k / 2, i.y - c.height / k / 2, c.width / k, c.height / k, undefined, 'FAST')
      }
    }
  })
  pdf.save(`${name}.pdf`)
}
