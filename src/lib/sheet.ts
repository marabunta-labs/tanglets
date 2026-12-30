/** Lays a puzzle out on paper as a list of simple things to draw, in millimetres. SVG and PDF are made from it. */
import { drawTangle, INK, PALETTE, type Item, type Kind } from './draw.ts'
import type { Picture } from './images.ts'
import { GAP, type Room } from './room.ts'
import type { Pt, Tangle } from './tangle.ts'

export const PAPERS = { a4: [210, 297], a5: [148, 210], letter: [215.9, 279.4], square: [215.9, 215.9] } as const
export type Paper = keyof typeof PAPERS
export type Page = { paper: Paper; landscape: boolean; margin: number; title: string; text: string }

/** What goes at the end of a rope: a picture, a name, a number or letter (which go in a circle), or nothing. */
export type Mark = Picture | string | null
export type Design = {
  kind: Kind
  /** One for each rope, by where it starts; null to colour it in. */
  colors: (string | null)[]
  starts: Mark[]
  ends: Mark[]
  /** The only end that counts, if there is just one. */
  prize: number | null
  /** Gaps to write the answers in. */
  answers: boolean
  page: Page
  frame: Frame
  /** Colour behind the ropes when they fill a shape. */
  tint?: string | null
}
export type Sheet = { w: number; h: number; items: Item[] }

/** Gaps for the answers go in two rows when they are too close together. */
const answerRows = (page: Page, n: number) => ((paperSize(page)[0] - 2 * page.margin) / n < 25 ? 2 : 1)
const ANSWERS = 12
/** Between the end of a rope and what goes there. */
const AWAY = 3

export function paperSize(p: Page): [number, number] {
  const [w, h] = PAPERS[p.paper]
  return p.landscape ? [h, w] : [w, h]
}

/** Steps of the grid for so many ropes, with `tangled` from 1 to 5 and `tight` from 0 (airy) to 1 (full). It does not depend on margins or texts, so they never change the puzzle. */
export function gridFor(page: Page, n: number, tangled: number, tight = 0) {
  const [w, h] = paperSize(page), across = Math.min(w, h) - 24, along = Math.max(w, h) - 24 - 44
  const cols = Math.max(4, Math.round(n + 1 + (tangled - 1) * (1 + n * 0.18) + tight))
  return { cols, rows: Math.max(3, Math.round((along / across) * (cols + 0.8) - 1.8)) }
}

/** About how many faces the grid of a shape has: some more than a page, for it to be recognised. */
export const facesFor = (page: Page, n: number, tangled: number, tight: number) => 60 + 0.65 * gridFor(page, n, tangled, tight).cols ** 2

/** Where everything goes. Ropes run along the longest side of the page: `across` and `along` is the room they have. If they fill a shape, `outline` is what it looks like and `spots` the places of what goes at the ends. */
export type Frame = { x: number; y: number; across: number; along: number; sideways: boolean; mark: number; area: { x: number; y: number; w: number; h: number }; spots?: Pt[]; outline?: Pt[] }

export function frameFor(page: Page, n: number, markSize: number, answers: boolean, room?: Room | null): Frame {
  const [w, h] = paperSize(page), sideways = w > h && !room
  const top = page.margin + (page.title.trim() ? 13 : 0) + (page.text.trim() ? 8 : 0)
  const area = { x: page.margin, y: top, w: w - 2 * page.margin, h: h - top - page.margin - (answers ? ANSWERS * answerRows(page, n) + 3 : 0) }
  // the biggest shape that leaves room around for the ends
  if (room) for (let k = Math.min(area.w / room.w, area.h / room.h); ; k *= 0.98) {
    const mark = Math.min(markSize, room.mark * k), away = Math.min(AWAY, GAP * k) + mark / 2, spots = room.ends.map(({ p, d }) => ({ x: p.x * k - d.x * away, y: p.y * k - d.y * away }))
    const [x0, x1] = [Math.min, Math.max].map((f, i) => f(i * room.w * k, ...spots.map((p) => p.x + (i - 0.5) * mark))), [y0, y1] = [Math.min, Math.max].map((f, i) => f(i * room.h * k, ...spots.map((p) => p.y + (i - 0.5) * mark)))
    if (x1 - x0 > area.w || y1 - y0 > area.h) continue
    const x = area.x + (area.w - x0 - x1) / 2, y = area.y + (area.h - y0 - y1) / 2
    return { x, y, across: room.w * k, along: room.h * k, sideways, mark, area, spots, outline: room.outline.map((p) => ({ x: x + p.x * k, y: y + p.y * k })) }
  }
  const across = sideways ? area.h : area.w, mark = Math.min(markSize, (across / n) * 0.92), band = mark + AWAY
  return { x: area.x + (sideways ? band : 0), y: area.y + (sideways ? 0 : band), across, along: (sideways ? area.w : area.h) - 2 * band, sideways, mark, area }
}

const circle = (x: number, y: number, r: number): Pt[] => Array.from({ length: 48 }, (_, i) => ({ x: x + Math.cos((i * Math.PI) / 24) * r, y: y + Math.sin((i * Math.PI) / 24) * r }))

export function layout(d: Design, t: Tangle, solution: boolean): Sheet {
  const { page, frame: f } = d, [w, h] = paperSize(page), n = t.strands.length
  const items: Item[] = d.tint && f.outline ? [{ t: 'fill', paths: [f.outline], color: d.tint }] : []
  // long texts shrink to fit; 0.56 is the average width of a letter
  const write = (text: string, y: number, size: number, bold: boolean) => {
    const s = text.trim()
    if (s) items.push({ t: 'text', text: s, x: w / 2, y, size: Math.min(size, f.area.w / (s.length * 0.56)), bold })
  }
  write(page.title, page.margin + 5, 9, true)
  write(page.text, f.area.y - 5, 5, false)

  const put = (p: Pt): Pt => (f.sideways ? { x: f.x + p.y, y: f.y + p.x } : { x: f.x + p.x, y: f.y + p.y })
  const turn = (p: Pt): Pt => (f.sideways ? { x: p.y, y: p.x } : p)
  const placed: Tangle = { ...t, strands: t.strands.map((r) => ({ ...r, pts: r.pts.map(put), dir: r.dir.map(turn) })) }
  // the solution tells ropes apart by colour, with the same ones if they were different already
  const apart = d.colors.every((c, k) => c && d.colors.indexOf(c) === k)
  const colors = solution ? t.strands.map((_, k) => (d.prize === null ? (apart ? d.colors[k] : PALETTE[k % PALETTE.length]) : t.strands.find((r) => r.from === k)!.to === d.prize ? '#ef4444' : '#d1d5db')) : d.colors
  items.push(...drawTangle(placed, d.kind, colors))

  const slot = f.spots ? f.mark * 1.1 : f.across / n, away = f.mark / 2 + AWAY, wide = f.sideways ? f.mark : slot * 0.92
  // names are all as big as the longest one allows
  const nameSize = (room: number, names: Mark[]) => Math.min(...names.map((m) => (typeof m === 'string' && m.length > 2 ? room / (m.length * 0.6) : Infinity)))
  const size = Math.min(f.mark * 0.45, nameSize(wide, [...d.starts, ...d.ends]))
  const show = (m: Mark, at: Pt) => {
    if (typeof m === 'string' && m.length > 2) items.push({ t: 'text', text: m, x: at.x, y: at.y, size, bold: true })
    else if (typeof m === 'string') {
      const r = Math.min(wide, f.mark) / 2
      items.push({ t: 'fill', paths: [circle(at.x, at.y, r)], color: '#ffffff' }, { t: 'lines', paths: [[...circle(at.x, at.y, r * 0.95), { x: at.x + r * 0.95, y: at.y }]], width: r * 0.1, color: INK }, { t: 'text', text: m, x: at.x, y: at.y, size: r * (m.length > 1 ? 0.95 : 1.2), bold: true })
    } else if (m) picture(m, at, wide, f.mark)
  }
  const picture = (m: Picture, at: Pt, w: number, h: number) => {
    const k = Math.min(w / m.w, h / m.h)
    items.push({ t: 'image', url: m.url, x: at.x - (m.w * k) / 2, y: at.y - (m.h * k) / 2, w: m.w * k, h: m.h * k, opacity: 1 })
  }
  const at = (k: number, end: boolean) => put(f.spots ? f.spots[end ? n + k : k] : { x: (k + 0.5) * slot, y: end ? f.along + away : -away })
  d.starts.forEach((m, k) => show(m, at(k, false)))
  d.ends.forEach((m, k) => {
    show(m, at(k, true))
    const from = t.strands.find((r) => r.to === k)!.from
    if (!solution || (d.prize !== null && k !== d.prize)) return
    // the solution shows next to each end what its rope comes from
    const p = at(k, true), r = Math.min(f.mark * 0.3, slot * 0.24), q = { x: p.x + (f.sideways ? f.mark : Math.min(slot, f.mark * 1.5)) / 2 - r * 0.8, y: p.y + f.mark / 2 - r * 0.8 }
    items.push({ t: 'fill', paths: [circle(q.x, q.y, r)], color: colors[from]! }, { t: 'fill', paths: [circle(q.x, q.y, r * 0.86)], color: '#ffffff' })
    const first = d.starts[from]
    if (typeof first === 'string') items.push({ t: 'text', text: first, x: q.x, y: q.y, size: Math.min(r * 1.2, nameSize(r * 1.6, [first])), bold: true })
    else if (first) picture(first, q, r * 1.25, r * 1.25)
  })

  if (d.answers) {
    const count = answerRows(page, n), each = Math.ceil(n / count), cell = f.area.w / each, box = Math.min(9, cell * 0.42)
    d.starts.forEach((m, k) => {
      const x = f.area.x + ((k % each) + 0.5) * cell, y = f.area.y + f.area.h + 3 + ANSWERS * (Math.floor(k / each) + 0.5), a = x + box * 0.1, b = a + box
      if (typeof m === 'string') items.push({ t: 'text', text: `${m} →`, x: x - box * 0.65, y, size: box * 0.6, bold: true })
      items.push({ t: 'lines', paths: [[{ x: a, y: y - box / 2 }, { x: b, y: y - box / 2 }, { x: b, y: y + box / 2 }, { x: a, y: y + box / 2 }, { x: a, y: y - box / 2 }]], width: 0.4, color: INK })
      const e = d.ends[t.strands.find((r) => r.from === k)!.to]
      if (solution && typeof e === 'string') items.push({ t: 'text', text: e, x: (a + b) / 2, y, size: box * 0.65, bold: true })
    })
  }
  return { w, h, items }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const n = (v: number) => String(Math.round(v * 100) / 100)
const trace = (p: Pt[]) => p.map((q, i) => `${i ? 'L' : 'M'}${n(q.x)} ${n(q.y)}`).join('')

export function toSvg(s: Sheet): string {
  const parts = s.items.map((i) => {
    if (i.t === 'lines') return `<path d="${i.paths.map(trace).join('')}" fill="none" stroke="${esc(i.color)}" stroke-width="${n(i.width)}" stroke-linecap="${i.butt ? 'butt' : 'round'}" stroke-linejoin="round"/>`
    if (i.t === 'fill') return `<path d="${i.paths.map((p) => `${trace(p)}Z`).join('')}" fill="${esc(i.color)}"/>`
    if (i.t === 'image') return `<image href="${esc(i.url)}" x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}" opacity="${i.opacity}"/>`
    return `<text x="${n(i.x)}" y="${n(i.y)}" dy=".35em" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${n(i.size)}"${i.bold ? ' font-weight="700"' : ''} fill="${esc(i.color ?? INK)}">${esc(i.text)}</text>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.w} ${s.h}" width="${s.w}mm" height="${s.h}mm"><rect width="${s.w}" height="${s.h}" fill="#fff"/>${parts.join('')}</svg>`
}
