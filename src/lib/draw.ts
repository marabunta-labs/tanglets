/** What the ropes are made of. Everything is vector: lines and filled shapes, in millimetres. */
import { along, cover, type Pt, type Strand, type Tangle } from './tangle.ts'

export type Item =
  | { t: 'lines'; paths: Pt[][]; width: number; color: string; butt?: boolean }
  | { t: 'fill'; paths: Pt[][]; color: string }
  | { t: 'image'; url: string; x: number; y: number; w: number; h: number; opacity: number }
  | { t: 'text'; text: string; x: number; y: number; size: number; bold: boolean; color?: string }

export type Kind = 'rope' | 'hose' | 'pipe' | 'snake' | 'cable' | 'ribbon'
/** Kinds and the colour each one starts with. */
export const COLORS: Record<Kind, string> = { rope: '#d9a45b', hose: '#3aa655', pipe: '#94a3b8', snake: '#7cb342', cable: '#475569', ribbon: '#60a5fa' }
export const KINDS = Object.keys(COLORS) as Kind[]
/** To tell ropes apart: as different as possible, also from their neighbours. */
export const PALETTE = ['#e23b3b', '#2f7de1', '#f2b01e', '#2fa84f', '#8e44c9', '#f27a1a', '#19a7a8', '#ec5fa3', '#8a5a34', '#7b8794']
export const INK = '#111827'

/** Mixes a colour with black (0) or white (255). */
const mix = (hex: string, to: number, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('')}`

type Look = { kind: Kind; w: number; edge: number; blank: boolean; dark: string; body: string; light: string; spot: string }

/** The points of a rope from one place to another, moved sideways towards the light. */
function slice(r: Strand, from: number, to: number, light = 0): Pt[] {
  const a = along(r, Math.max(0, from)), b = along(r, Math.min(r.length, to))
  const move = (p: Pt, d: Pt): Pt => { const k = (d.y - d.x) * light; return { x: p.x - d.y * k, y: p.y + d.x * k } }
  return [move(a.p, a.d), ...r.pts.slice(a.lo + 1, b.lo + 1).map((p, i) => move(p, r.dir[a.lo + 1 + i])), move(b.p, b.d)]
}
/** A point beside the rope: `u` goes from -1 to 1 across it. */
const beside = (r: Strand, s: number, u: number, w: number): Pt => { const { p, d } = along(r, s); return { x: p.x - (d.y * u * w) / 2, y: p.y + (d.x * u * w) / 2 } }

/** The rope from one place to another; the same for all of it and for the bits drawn again where it goes over. */
function stretch(r: Strand, from: number, to: number, k: Look): Item[] {
  const { w, edge } = k
  // the dark border ends a bit before the rest, or a thin line would be seen where a bit was drawn again
  const border = slice(r, from, to), path = slice(r, from - edge, to + edge)
  const line = (width: number, color: string, paths = [path]): Item => ({ t: 'lines', paths, width, color, butt: true })
  /** Places every `step`, always the same ones however the rope is cut. */
  const every = (step: number, more = 0) => { const out: number[] = []; for (let i = Math.ceil((from - more) / step); i * step <= to + more; i++) out.push(i * step); return out }
  const base = [line(w, k.dark, [border]), line(w - 2 * edge, k.body)]

  if (k.kind === 'rope') {
    const step = w * 0.52, strands = every(step, w * 0.45).filter((s) => s > step * 1.5 && s < r.length - step * 1.5).map((s) => {
      const side = (at: number) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u) => beside(r, at + w * 0.42 * u * (1.25 - 0.25 * u * u), u * 0.96, w))
      return [...side(s - step / 2), beside(r, s + w * 0.42, 1.12, w), ...side(s + step / 2).reverse(), beside(r, s - w * 0.42, -1.12, w)]
    })
    return [line(w * 0.96, k.dark, [border]), line(w * 0.96 - 2 * edge, k.body), { t: 'fill', paths: strands, color: k.body }, { t: 'lines', paths: strands.map((p) => [...p, p[0]]), width: edge * 0.8, color: k.dark }]
  }
  if (k.kind === 'snake') {
    // the marks at the ends of the stretch are cut exactly there, so that they match what was drawn before
    const half = w * 0.42, first = from - edge, last = to + edge
    const marks = every(w * 1.15, half + edge).filter((c) => c > w * 2.2 && c < r.length - w * 3.4).map((c) => {
      const at = [c - half, first, c, last, c + half].filter((s) => s >= Math.max(first, c - half) && s <= Math.min(last, c + half)).sort((x, y) => x - y)
      return [0.58, -0.58].map((u) => at.map((s) => beside(r, s, u * (1 - Math.abs(s - c) / half), w)))
    })
    return [...base, k.blank ? { t: 'lines', paths: marks.flat(), width: edge * 0.8, color: k.dark } : { t: 'fill', paths: marks.map(([a, b]) => [...a, ...b.reverse()]), color: k.spot }]
  }
  if (k.kind === 'ribbon') return base
  if (k.blank) return k.kind === 'hose' ? [...base, line(edge * 0.8, k.dark, [-0.3, 0.3].map((u) => path.map((_, i) => { const a = Math.max(0, from - edge), s = a + ((Math.min(r.length, to + edge) - a) * i) / (path.length - 1); return beside(r, s, u, w) })))] : base
  // round things shine on the side of the light
  const shine: Item[] = [line(w * (k.kind === 'pipe' ? 0.26 : 0.16), k.light, [slice(r, from - edge, to + edge, w * (k.kind === 'pipe' ? 0.12 : 0.14))])]
  return k.kind === 'hose' ? [...base, line(w * 0.14, k.spot), ...shine] : [...base, ...shine]
}

/** What each kind has at its ends. */
function tips(r: Strand, k: Look): Item[] {
  const { w, edge } = k, L = r.length
  const shape = (at: (a: number, u: number) => Pt, list: [number, number][]) => list.map(([a, u]) => at(a, u))
  const start = (a: number, u: number) => { const { p, d } = along(r, 0); return { x: p.x + d.x * a * w - d.y * u * w, y: p.y + d.y * a * w + d.x * u * w } }
  const end = (a: number, u: number) => { const { p, d } = along(r, L); return { x: p.x - d.x * a * w - d.y * u * w, y: p.y - d.y * a * w + d.x * u * w } }
  const solid = (path: Pt[], color: string, open = false): Item[] => [{ t: 'fill', paths: [path], color: k.blank ? '#ffffff' : color }, { t: 'lines', paths: [open ? path : [...path, path[0]]], width: edge, color: k.dark }]
  const box = (a: number, b: number, u: number, v = u): [number, number][] => [[a, -u], [b, -v], [b, v], [a, u]]
  const round = (at: Pt, size: number) => Array.from({ length: 14 }, (_, i) => ({ x: at.x + Math.cos((i * Math.PI) / 7) * size * w, y: at.y + Math.sin((i * Math.PI) / 7) * size * w }))
  if (k.kind === 'rope') return [start, end].flatMap((at) => solid(shape(at, box(0.1, 0.75, 0.56)), k.spot))
  if (k.kind === 'pipe') return [start, end].flatMap((at) => [...solid(shape(at, box(0, 0.4, 0.68)), k.body)])
  if (k.kind === 'hose') return [...solid(shape(start, box(0, 0.3, 0.68)), '#e8b93c'), ...solid(shape(start, box(0.3, 0.75, 0.56)), '#e8b93c'), ...solid(shape(end, box(0, 1.3, 0.3, 0.6)), '#e8b93c'), ...solid(shape(end, box(1.3, 1.6, 0.68)), '#e8b93c')]
  if (k.kind === 'cable') {
    const prongs: Item = { t: 'lines', paths: [[start(0, -0.35), start(0.8, -0.35)], [start(0, 0.35), start(0.8, 0.35)]], width: w * 0.22, color: k.blank ? k.dark : '#94a3b8', butt: true }
    return [prongs, ...solid(shape(start, [[0.6, -0.75], [1.5, -0.75], [2, -0.4], [2, 0.4], [1.5, 0.75], [0.6, 0.75]]), k.body), ...solid(shape(end, box(0, 0.7, 0.6)), k.body)]
  }
  if (k.kind === 'snake') {
    const head = shape(start, [[2.1, 0.46], [1.6, 0.7], [1.1, 0.78], [0.6, 0.55], [0.35, 0.28], [0.35, -0.28], [0.6, -0.55], [1.1, -0.78], [1.6, -0.7], [2.1, -0.46]])
    // as wide as the body, whose border is inside its width and not around it
    const tail = [1, -1].flatMap((side) => Array.from({ length: 9 }, (_, i) => (side > 0 ? i : 8 - i) / 8).map((v) => beside(r, L - w * 3.4 * (1 - v), side * (1 - edge / w) * (1 - v ** 1.5), w)))
    return [
      { t: 'lines', paths: [[start(0.4, 0), start(-0.05, 0), start(-0.3, -0.2)], [start(-0.05, 0), start(-0.3, 0.2)]], width: w * 0.11, color: k.blank ? k.dark : '#dc2626' },
      ...solid(head, k.body, true),
      { t: 'fill', paths: [round(start(1.05, -0.4), 0.2), round(start(1.05, 0.4), 0.2)], color: k.blank ? k.dark : '#ffffff' },
      { t: 'fill', paths: [round(start(0.98, -0.4), 0.11), round(start(0.98, 0.4), 0.11)], color: k.blank ? '#ffffff' : INK },
      ...solid(tail, k.body, true),
    ]
  }
  return [{ t: 'lines', paths: [[start(0, -0.5), start(0, 0.5)], [end(0, -0.5), end(0, 0.5)]], width: edge, color: k.dark, butt: true }]
}

/** @param colors one for each rope; null leaves them white, to be coloured in */
export function drawTangle(t: Tangle, kind: Kind, colors: (string | null)[]): Item[] {
  const w = t.width, items: Item[] = []
  const looks = t.strands.map((r): Look => {
    const c = colors[r.from], blank = c === null
    return { kind, w, edge: Math.max(0.2, w * 0.075), blank, dark: blank ? INK : mix(c, 0, 0.6), body: c ?? '#ffffff', light: blank ? '#ffffff' : mix(c, 255, 0.5), spot: blank ? '#ffffff' : kind === 'hose' ? mix(c, 255, 0.72) : mix(c, 0, 0.35) }
  })
  t.strands.forEach((r, i) => items.push(...stretch(r, kind === 'snake' ? w : 0, r.length - w * (kind === 'snake' ? 3.3 : kind === 'hose' ? 1.2 : 0), looks[i])))
  // pipes are joined here and there, on straight bits away from crossings
  const straight = (r: Strand, s: number) => { const a = along(r, s - w * 0.6).d, b = along(r, s + w * 0.6).d; return a.x * b.x + a.y * b.y > 0.97 }
  if (kind === 'pipe') t.strands.forEach((r, i) => {
    const busy = t.crossings.flatMap((c) => [c.over, c.under]).filter((p) => p.strand === i).map((p) => p.s).concat(0, r.length).sort((a, b) => a - b)
    const joints = busy.slice(1).flatMap((s, j) => (s - busy[j] > w * 2.6 && straight(r, (s + busy[j]) / 2) ? [(s + busy[j]) / 2] : []))
    for (const s of joints) items.push({ t: 'lines', paths: [slice(r, s - w * 0.26, s + w * 0.26)], width: w * 1.3, color: looks[i].dark, butt: true }, { t: 'lines', paths: [slice(r, s - w * 0.26 + looks[i].edge, s + w * 0.26 - looks[i].edge)], width: w * 1.3 - 2 * looks[i].edge, color: looks[i].blank ? '#ffffff' : mix(looks[i].body, 255, 0.2), butt: true })
  })
  for (const c of t.crossings) {
    const half = cover(w, c.angle)
    items.push(...stretch(t.strands[c.over.strand], c.over.s - half, c.over.s + half, looks[c.over.strand]))
  }
  t.strands.forEach((r, i) => items.push(...tips(r, looks[i])))
  return items
}
