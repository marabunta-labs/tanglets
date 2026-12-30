/** Turns lines drawn by hand into ropes: they keep how they cross, and get room, smooth curves and a place at each end. */
import { rng } from './random.ts'
import { cuts, doubts, lerp, settle, spline, strand, weave, type Pt, type Tangle } from './tangle.ts'

export const MOST = 10

/** The same line with points every `step`, without the shaking of the hand. */
function smooth(line: Pt[], step: number): Pt[] {
  const even = [line[0]]
  let left = step
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1]
    for (let d = Math.hypot(line[i].x - a.x, line[i].y - a.y); d >= left; d = Math.hypot(line[i].x - a.x, line[i].y - a.y)) { a = lerp(a, line[i], left / d); even.push(a); left = step }
    left -= Math.hypot(line[i].x - a.x, line[i].y - a.y)
  }
  return even.map((_, i) => {
    const k = Math.min(3, i, even.length - 1 - i), some = even.slice(i - k, i + k + 1)
    return { x: some.reduce((s, p) => s + p.x, 0) / some.length, y: some.reduce((s, p) => s + p.y, 0) / some.length }
  })
}

const LEAD = 0.9
type Spot = { s: number; cross: number }

function attempt(lines: Pt[][], w: number, h: number, thick: number, tight: number, seed: number, size: number): Tangle {
  // everything is worked out with the room of one rope as the unit
  const n = lines.length, W = w / size, H = h / size
  const place = (list: number[]) => { const order = list.map((_, i) => i).sort((a, b) => list[a] - list[b]); return list.map((_, i) => order.indexOf(i)) }
  const from = place(lines.map((l) => l[0].x)), to = place(lines.map((l) => l[l.length - 1].x)), slot = (k: number) => ((k + 0.5) / n) * W
  const ways = lines.map((l, k) => {
    const pts = l.map((p) => ({ x: Math.max(0.4, Math.min(W - 0.4, p.x / size)), y: Math.max(LEAD, Math.min(H - LEAD, p.y / size)) }))
    const first = pts.findIndex((p) => p.y > LEAD), last = pts.findLastIndex((p) => p.y < H - LEAD)
    const inside = first >= 0 && last > first ? pts.slice(first, last + 1) : [{ x: slot(from[k]), y: LEAD }, { x: slot(to[k]), y: H - LEAD }]
    return strand(from[k], to[k], smooth([{ x: slot(from[k]), y: LEAD * 0.6 }, ...inside, { x: slot(to[k]), y: H - LEAD * 0.6 }], 0.1).map((p) => ({ p, front: 0 })))
  })

  // both ropes get a point at each crossing, and between them as many as they need to keep their shape
  const spots: Spot[][] = ways.map(() => []), found = cuts(ways, 0.5)
  found.forEach(({ a, b }, cross) => { spots[a.strand].push({ s: a.s, cross }); spots[b.strand].push({ s: b.s, cross }) })
  const pins: Pt[][] = found.map(() => [])
  const controls = ways.map((r, k) => {
    const q = LEAD * 0.45, a = slot(r.from), b = slot(r.to), out: Pt[] = [{ x: a, y: -q }, { x: a, y: 0 }, { x: a, y: q }]
    const at = (s: number) => { let i = r.s.findIndex((v) => v >= s); if (i < 1) i = 1; return lerp(r.pts[i - 1], r.pts[i], Math.min(1, (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1))) }
    const stops = [{ s: 0, cross: -1 }, ...spots[k].sort((x, y) => x.s - y.s), { s: r.length, cross: -1 }]
    stops.slice(1).forEach((stop, i) => {
      const before = stops[i], len = stop.s - before.s
      const other = (x: Spot) => (x.cross < 0 ? -1 : found[x.cross].a.strand === k ? found[x.cross].b.strand : found[x.cross].a.strand)
      // a loop needs a few points to stay round, and two ropes that cross twice in a row need some to come apart
      const least = stop.cross >= 0 && stop.cross === before.cross ? 4 : stop.cross >= 0 && other(stop) === other(before) ? 1 : 0
      const count = Math.max(least, Math.round(len / 0.95) - 1)
      for (let j = 1; j <= count; j++) out.push(at(before.s + (len * j) / (count + 1)))
      if (stop.cross >= 0) { const p = at(stop.s); out.push(p); pins[stop.cross].push(p) }
    })
    out.push({ x: b, y: H - q }, { x: b, y: H }, { x: b, y: H + q })
    return out
  })
  settle(controls, 3, pins.map(([a, b]) => [a, b]), new Set(), { x0: 0.3, y0: LEAD * 0.7, x1: W - 0.3, y1: H - LEAD * 0.7 }, 160, tight, thick, 0.55)

  const strands = controls.map((c, k) => {
    const raw = [{ x: slot(from[k]), y: 0 }]
    for (let i = 0; i < c.length - 3; i++) for (let j = 0; j < 12; j++) raw.push(spline(c, i + 1, (j + 0.5) / 12))
    return strand(from[k], to[k], [...raw, { x: slot(to[k]), y: H }].map((p) => ({ p: { x: p.x * size, y: p.y * size }, front: 0 })))
  })
  return { w, h, width: size * thick, strands, crossings: weave(strands, size, rng(seed * 7919 + 13)), coils: [] }
}

/**
 * @param drawn one line for each rope, from 0 to 1 across and along the page
 * @param w, h room in millimetres
 */
export function arrange(drawn: Pt[][], w: number, h: number, thick: number, tight: number, seed: number): Tangle {
  if (!drawn.length) return { w, h, width: thick * (w / 6), strands: [], crossings: [], coils: [] }
  // each one goes down, however it was drawn
  const lines = drawn.map((l) => { const p = l.map((q) => ({ x: q.x * w, y: q.y * h })); return p[0].y <= p[p.length - 1].y ? p : p.reverse() })
  const length = lines.reduce((s, l) => s + l.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - l[i].x, p.y - l[i].y), h * 0.1), 0)
  // the more that was drawn, the thinner they have to be, and also if there are small curls or crossings close together
  const passes = lines.map((): { s: number; cross: number }[] => [])
  cuts(lines.map((l) => strand(0, 0, smooth(l, 1).map((p) => ({ p, front: 0 })))), 10).forEach(({ a, b }, cross) => [a, b].forEach((x) => passes[x.strand].push({ s: x.s, cross })))
  const gaps = passes.flatMap((l) => l.sort((a, b) => a.s - b.s).slice(1).map((p, i) => (p.s - l[i].s) / (p.cross === l[i].cross ? 3 : 1))).sort((a, b) => a - b)
  const small = gaps.length ? gaps[Math.floor(gaps.length / 3)] : w
  let size = Math.max(w / 18, Math.min(w / Math.max(5, lines.length + 2), (1.35 * w * h) / length, small * 1.8)), best: { t: Tangle; bad: number } | null = null
  for (let i = 0; i < 6 && best?.bad !== 0; i++, size *= 0.86) {
    const t = attempt(lines, w, h, thick, tight, seed, size), bad = doubts(t).length
    if (!best || bad < best.bad) best = { t, bad }
  }
  return best!.t
}
