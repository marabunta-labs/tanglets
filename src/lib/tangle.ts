/** Gives a plan its shape: smooth ropes in millimetres, with their corkscrews, and which one goes over at each crossing. */
import { plan, type Coil, type Plan } from './plan.ts'
import { rng } from './random.ts'

export type Pt = { x: number; y: number }
/** `s` is how far along the rope each point is, `dir` where it heads, and `front` how near the viewer it is inside a coil (0 outside). */
export type Strand = { from: number; to: number; pts: Pt[]; s: number[]; dir: Pt[]; front: number[]; length: number }
export type Pass = { strand: number; s: number }
export type Crossing = { over: Pass; under: Pass; at: Pt; angle: number }
/** `coils` tells where each corkscrew ended up, and how far it reaches. */
export type Tangle = { w: number; h: number; width: number; strands: Strand[]; crossings: Crossing[]; coils: { coil: Coil; at: Pt; r: number }[] }

const SAMPLES = 12 // per step of the plan

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** Uniform cubic B-spline: it cuts corners, and is exactly straight where three points are in line, as at crossings. */
function spline(c: Pt[], k: number, t: number): Pt {
  const u = 1 - t, a = (u * u * u) / 6, b = (3 * t * t * t - 6 * t * t + 4) / 6, d = (3 * u * u * u - 6 * u * u + 4) / 6, e = (t * t * t) / 6
  return { x: a * c[k - 1].x + b * c[k].x + d * c[k + 1].x + e * c[k + 2].x, y: a * c[k - 1].y + b * c[k].y + d * c[k + 1].y + e * c[k + 2].y }
}

/** A gentle deformation of the whole page, so that the grid is not seen. */
function waves(rand: () => number, size: number) {
  const list = Array.from({ length: 6 }, () => { const a = rand() * 2 * Math.PI, k = (2 * Math.PI) / (3 + rand() * 3); return { x: Math.cos(a) * k, y: Math.sin(a) * k, f: rand() * 2 * Math.PI } })
  const sum = (p: Pt, part: typeof list) => part.reduce((s, w) => s + Math.sin(p.x * w.x + p.y * w.y + w.f), 0) / 2
  return (p: Pt): Pt => ({ x: p.x + size * sum(p, list.slice(0, 3)), y: p.y + size * sum(p, list.slice(3)) })
}

/**
 * Lets the ropes settle: they straighten up and push each other away until the grid is gone, without
 * ever leaving a crossing. `ropes` are changed; `fixed` points at both ends of each one stay.
 */
function settle(ropes: Pt[][], fixed: number, crossings: [Pt, Pt][], coiled: Set<Pt>, box: { x0: number; y0: number; x1: number; y1: number }, times: number) {
  type Dot = { p: Pt; q: Pt; rope: number; i: number } // a point, or the middle of two
  const near = new Map<Pt, Set<Pt>>() // points of the same crossing, which are meant to be close
  const beside = (r: Pt[], i: number) => [r[i - 1], r[i], r[i + 1]].filter(Boolean)
  const place = new Map<Pt, [Pt[], number]>()
  ropes.forEach((r) => r.forEach((p, i) => place.set(p, [r, i])))
  const arms: [Pt, Pt, Pt, Pt][] = [], eyes: Pt[][] = []
  for (const [a, b] of crossings) {
    const [ra, i] = place.get(a)!, [rb, j] = place.get(b)!, all = [...beside(ra, i), ...beside(rb, j)]
    for (const p of all) near.set(p, new Set([...(near.get(p) ?? []), ...all]))
    arms.push([ra[i - 1], ra[i + 1], rb[j - 1], rb[j + 1]])
    if (ra === rb && Math.abs(i - j) < 9) eyes.push(ra.slice(Math.min(i, j), Math.max(i, j)))
  }
  const push = new Map<Pt, Pt>()
  const add = (p: Pt, x: number, y: number) => { const f = push.get(p); if (f) { f.x += x; f.y += y } else push.set(p, { x, y }) }
  const apart = (a: Dot, b: Dot, least: number, k: number) => {
    const ax = (a.p.x + a.q.x) / 2, ay = (a.p.y + a.q.y) / 2, bx = (b.p.x + b.q.x) / 2, by = (b.p.y + b.q.y) / 2
    const d = Math.hypot(ax - bx, ay - by) || 1e-6, f = d < least ? (k * (least - d)) / d / 2 : 0
    if (f) for (const p of [a.p, a.q]) add(p, (f * (ax - bx)) / 2, (f * (ay - by)) / 2)
    if (f) for (const p of [b.p, b.q]) add(p, (-f * (ax - bx)) / 2, (-f * (ay - by)) / 2)
  }
  const dots: Dot[] = ropes.flatMap((r, rope) => r.flatMap((p, i) => (i + 1 < r.length ? [{ p, q: p, rope, i }, { p, q: r[i + 1], rope, i: i + 0.5 }] : [{ p, q: p, rope, i }])))
  for (let n = 0; n < times; n++) {
    push.clear()
    for (const r of ropes) for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i], c = r[i + 1], d = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6, wrong = d > 1.2 ? d - 1.2 : d < 0.75 ? d - 0.75 : 0
      if (wrong) { const x = ((b.x - a.x) / d) * wrong * 0.2, y = ((b.y - a.y) / d) * wrong * 0.2; add(a, x, y); add(b, -x, -y) }
      if (!c) continue
      const k = coiled.has(b) ? 0.3 : 0.16, x = ((a.x + c.x) / 2 - b.x) * k, y = ((a.y + c.y) / 2 - b.y) * k
      add(b, x, y); add(a, -x / 2, -y / 2); add(c, -x / 2, -y / 2)
    }
    const cells = new Map<number, Dot[]>()
    for (const d of dots) {
      const x = Math.floor((d.p.x + d.q.x) / 2 / 1.2), y = Math.floor((d.p.y + d.q.y) / 2 / 1.2)
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const o of cells.get(i * 1000 + j) ?? []) {
        if (o.rope === d.rope && Math.abs(o.i - d.i) < 2.4) continue
        if (near.get(d.p)?.has(o.p) || near.get(d.p)?.has(o.q) || near.get(d.q)?.has(o.p) || near.get(d.q)?.has(o.q)) continue
        apart(d, o, coiled.has(d.p) || coiled.has(o.p) ? 1.12 : 0.95, 0.5)
      }
      const list = cells.get(x * 1000 + y)
      if (list) list.push(d); else cells.set(x * 1000 + y, [d])
    }
    // the four arms of a crossing spread, so that it stays close to a right angle
    for (const [a, b, c, d] of arms) for (const [p, q] of [[a, c], [a, d], [b, c], [b, d]]) apart({ p, q: p, rope: 0, i: 0 }, { p: q, q, rope: 0, i: 0 }, 1.3, 0.35)
    // small loops stay open
    for (const eye of eyes) {
      const x = eye.reduce((s, p) => s + p.x, 0) / eye.length, y = eye.reduce((s, p) => s + p.y, 0) / eye.length
      for (const p of eye) { const d = Math.hypot(p.x - x, p.y - y) || 1e-6, f = (Math.max(0, 0.85 - d) * 0.5) / d; add(p, (p.x - x) * f, (p.y - y) * f) }
    }
    const still = new Set(ropes.flatMap((r) => [...r.slice(0, fixed), ...r.slice(-fixed)]))
    for (const [p, f] of push) if (!still.has(p)) {
      const k = Math.min(1, 0.12 / (Math.hypot(f.x, f.y) || 1))
      p.x = Math.max(box.x0, Math.min(box.x1, p.x + f.x * k)); p.y = Math.max(box.y0, Math.min(box.y1, p.y + f.y * k))
    }
    for (const [a, b] of crossings) { a.x = b.x = (a.x + b.x) / 2; a.y = b.y = (a.y + b.y) / 2 }
  }
}

/** Point, direction and depth at any place of a rope. */
export function along(r: Strand, s: number) {
  let lo = 0, hi = r.s.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (r.s[mid] <= s) lo = mid; else hi = mid }
  const t = (s - r.s[lo]) / (r.s[hi] - r.s[lo] || 1), d = lerp(r.dir[lo], r.dir[hi], Math.max(0, Math.min(1, t))), n = Math.hypot(d.x, d.y) || 1
  return { p: lerp(r.pts[lo], r.pts[hi], t), d: { x: d.x / n, y: d.y / n }, lo }
}

function strand(from: number, to: number, raw: { p: Pt; front: number }[]): Strand {
  const pts = raw.map((q) => q.p), s = [0]
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const dir = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / n, y: (b.y - a.y) / n } })
  return { from, to, pts, s, dir, front: raw.map((q) => q.front), length: s[s.length - 1] }
}

/** Where the ropes cut each other or themselves. */
function cuts(strands: Strand[], cell: number) {
  const found: { a: Pass; b: Pass; at: Pt; angle: number; fa: number; fb: number }[] = []
  const seen = new Map<number, [number, number][]>()
  strands.forEach((r, k) => {
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const p = r.pts[i], q = r.pts[i + 1], near = new Set<[number, number]>()
      for (let x = Math.floor(Math.min(p.x, q.x) / cell); x <= Math.floor(Math.max(p.x, q.x) / cell); x++) for (let y = Math.floor(Math.min(p.y, q.y) / cell); y <= Math.floor(Math.max(p.y, q.y) / cell); y++) {
        const key = (x + 500) * 10000 + y + 500, list = seen.get(key) ?? []
        if (!list.length) seen.set(key, list)
        list.forEach((o) => near.add(o))
        list.push([k, i])
      }
      const done = new Set<number>()
      for (const [k2, j] of near) {
        if ((k2 === k && i - j < 3) || done.has(k2 * 1e6 + j)) continue
        done.add(k2 * 1e6 + j)
        const o = strands[k2], a = o.pts[j], b = o.pts[j + 1]
        const rx = q.x - p.x, ry = q.y - p.y, sx = b.x - a.x, sy = b.y - a.y, det = rx * sy - ry * sx
        if (Math.abs(det) < 1e-12) continue
        const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / det, u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / det
        if (t < 0 || t >= 1 || u < 0 || u >= 1) continue
        const turn = Math.abs(Math.atan2(det, rx * sx + ry * sy))
        found.push({ a: { strand: k, s: r.s[i] + t * (r.s[i + 1] - r.s[i]) }, b: { strand: k2, s: o.s[j] + u * (o.s[j + 1] - o.s[j]) }, at: lerp(p, q, t), angle: Math.min(turn, Math.PI - turn), fa: r.front[i], fb: o.front[j] })
      }
    }
  })
  return found
}

/**
 * @param w, h room in millimetres; ropes go in at the top and come out at the bottom, evenly spread
 * @param thick rope thickness, as a part of the distance between ropes
 * @param wavy how long the ropes are left to settle; 0 keeps the straight lines of the grid, as in pipes
 */
export function tangle(p: Plan, w: number, h: number, thick: number, wavy: number, seed: number): Tangle {
  const rand = rng(seed * 7919 + 13)
  // everything is worked out in steps of the plan and stretched at the end, so that the puzzle stays the same on any page
  const W = p.cols + 0.8, H = p.rows + 1.8, kx = w / W, ky = h / H, lead = 0.9
  const bend = waves(rand, wavy ? 0.2 : 0)
  const slot = (k: number) => ((k + 0.5) / p.n) * W

  const controls = p.ways.map((way): Pt[] => {
    const a = slot(way.from), b = slot(way.to), q = lead * 0.45
    return [
      { x: a, y: -q }, { x: a, y: 0 }, { x: a, y: q },
      ...way.nodes.map(([i, j]) => bend({ x: i + 0.4, y: lead + j })),
      { x: b, y: H - q }, { x: b, y: H }, { x: b, y: H + q },
    ]
  })
  if (wavy) {
    const met = new Map<string, Pt>(), crossed: [Pt, Pt][] = [], coiled = new Set<Pt>()
    p.ways.forEach((way, k) => {
      way.nodes.forEach(([i, j], n) => {
        const a = way.nodes[n - 1] ?? [i, j - 1], b = way.nodes[n + 1] ?? [i, j + 1], q = controls[k][n + 3]
        if (a[0] + b[0] !== 2 * i || a[1] + b[1] !== 2 * j) return
        const other = met.get(`${i},${j}`)
        if (other) crossed.push([other, q]); else met.set(`${i},${j}`, q)
      })
      for (const { a, b } of way.coils) for (let n = a; n <= b; n++) coiled.add(controls[k][n + 3])
    })
    settle(controls, 3, crossed, coiled, { x0: 0.3, y0: lead * 0.7, x1: W - 0.3, y1: H - lead * 0.7 }, wavy)
  }

  const coils: Tangle['coils'] = []
  const strands = p.ways.map((way, which) => {
    const control = controls[which], b = slot(way.to)
    const centre = (at: number) => spline(control, 1 + Math.min(control.length - 4, Math.floor(at)), at - Math.min(control.length - 4, Math.floor(at)))
    const total = control.length - 3
    const raw: { p: Pt; front: number }[] = [{ p: { x: slot(way.from), y: 0 }, front: 0 }]
    // points are never on the corners of the plan, where crossings are, so that each one is found just once
    const plain = (from: number, to: number) => { for (let i = Math.ceil(from * SAMPLES - 0.5); (i + 0.5) / SAMPLES < to; i++) raw.push({ p: centre((i + 0.5) / SAMPLES), front: 0 }) }
    let at = 0
    for (const coil of way.coils) {
      // as many turns as fit, in the middle of the run
      const a0 = coil.a + 2 + 0.3, b0 = coil.b + 2 - 0.3, len = Math.hypot(centre(b0).x - centre(a0).x, centre(b0).y - centre(a0).y), pitch = Math.max(0.95, thick * 3.1)
      const turns = Math.max(1, Math.floor(len / pitch)), half = ((b0 - a0) / 2) * Math.min(1, (turns * pitch * (turns === 1 ? 0.8 : turns === 2 ? 1.15 : 1)) / len), from = (a0 + b0) / 2 - half, to = (a0 + b0) / 2 + half
      plain(at, from)
      const steps = turns * 32, side = rand() < 0.5 ? -1 : 1, middle = centre((a0 + b0) / 2)
      const r = Math.min(0.42, turns === 1 ? 1 : half / turns)
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, c = centre(from + (to - from) * t), a = centre(from + (to - from) * t - 0.05), e = centre(from + (to - from) * t + 0.05), n = Math.hypot(e.x - a.x, e.y - a.y)
        const d = { x: (e.x - a.x) / n, y: (e.y - a.y) / n }, turn = t * turns * 2 * Math.PI
        // it starts and ends on the line with a smaller turn; in between, the line moves aside to leave the coil in the middle
        const q = Math.min(1, Math.min(t, 1 - t) * turns * 2), aside = q * q * (3 - 2 * q), size = r * (0.7 + 0.3 * aside)
        const f = size * 1.15 * Math.sin(turn), g = coil.hand * (size * (1 - Math.cos(turn)) - r * 0.6 * aside)
        raw.push({ p: { x: c.x + d.x * f - d.y * g, y: c.y + d.y * f + d.x * g }, front: side * (Math.sin(turn) || 1e-6) })
      }
      at = to
      coils.push({ coil, at: { x: middle.x * kx, y: middle.y * ky }, r: (half + 0.9) * Math.max(kx, ky) })
    }
    plain(at, total)
    raw.push({ p: { x: b, y: H }, front: 0 })
    return strand(way.from, way.to, raw.map(({ p, front }) => ({ p: { x: p.x * kx, y: p.y * ky }, front })))
  })

  const unit = Math.min(kx, ky), width = unit * thick
  const crossings = cuts(strands, unit / 3).map(({ a, b, at, angle, fa, fb }): Crossing => {
    const first = a.strand === b.strand && fa && fb ? fa > fb : rand() < 0.5
    return { over: first ? a : b, under: first ? b : a, at, angle }
  })
  return { w, h, width, strands, crossings, coils }
}

/** How much of a rope is drawn again on each side of a crossing for it to cover the other one. */
export const cover = (width: number, angle: number) => (width / 2) * ((1 + Math.cos(angle)) / Math.sin(angle)) + width * 0.12

/**
 * Places where the eye could take the wrong rope: two that touch without crossing, or crossings on top of each other.
 * @param strict more than 1 asks for more room
 */
export function doubts(t: Tangle, strict = 1): Pt[] {
  const gap = t.width * 1.18 * strict, out: Pt[] = []
  const dots = t.strands.flatMap((r, strand) => Array.from({ length: Math.floor(r.length / (t.width / 2)) + 1 }, (_, i) => ({ strand, s: (i * t.width) / 2, p: along(r, (i * t.width) / 2).p })))
  const passes = t.strands.map((_, k) => t.crossings.flatMap((c) => [{ c, me: c.over, it: c.under }, { c, me: c.under, it: c.over }]).filter((x) => x.me.strand === k).sort((a, b) => a.me.s - b.me.s))
  const cells = new Map<string, typeof dots>()
  for (const d of dots) {
    const x = Math.floor(d.p.x / gap), y = Math.floor(d.p.y / gap)
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const o of cells.get(`${i},${j}`) ?? []) {
      if (Math.hypot(d.p.x - o.p.x, d.p.y - o.p.y) > gap || (o.strand === d.strand && Math.abs(o.s - d.s) < t.width * 2.6)) continue
      const reach = (c: Crossing) => gap / (2 * Math.sin(c.angle / 2)) + t.width * (c.over.strand === c.under.strand ? 0.9 : 0.6)
      if (!passes[d.strand].some(({ c, me, it }) => it.strand === o.strand && Math.abs(me.s - d.s) < reach(c) && Math.abs(it.s - o.s) < reach(c))) out.push(d.p)
    }
    cells.set(`${x},${y}`, [...(cells.get(`${x},${y}`) ?? []), d])
  }
  for (const c of t.crossings) if (c.angle < 0.6 * strict) out.push(c.at)
  for (const list of passes) list.slice(1).forEach((b, i) => { if (b.me.s - list[i].me.s < cover(t.width, b.c.angle) + cover(t.width, list[i].c.angle) - t.width * (1.24 - strict)) out.push(b.c.at) })
  return out
}

export const THICKEST = 0.3

/** A plan whose ropes can be told apart everywhere, even with the thickest ones. */
export function clearPlan(n: number, cols: number, rows: number, coils: number, wavy: number, seed: number): Plan {
  let best: { plan: Plan; value: number } | null = null
  for (let i = 0; i < 4; i++) {
    let p = plan(n, cols, rows, 0.18, coils, seed * 1009 + i), bad: Pt[] = []
    const count = () => p.ways.reduce((s, w) => s + w.coils.length, 0)
    const wanted = count(), turned = new Set<string>()
    for (let round = 0; round < 6; round++) {
      const t = tangle(p, cols + 0.8, rows + 1.8, THICKEST, wavy, seed)
      bad = doubts(t, 1.08)
      const guilty = new Set(t.coils.filter((c) => bad.some((q) => Math.hypot(q.x - c.at.x, q.y - c.at.y) < c.r)).map((c) => c.coil))
      if (!guilty.size) break
      // a coil in the way turns to the other side; if that does not help either, it goes
      p = { ...p, ways: p.ways.map((w, k) => ({ ...w, coils: w.coils.flatMap((c): Coil[] => {
        if (!guilty.has(c)) return [c]
        const id = `${k},${c.a}`
        return turned.has(id) ? [] : (turned.add(id), [{ ...c, hand: c.hand === 1 ? -1 : 1 }])
      }) })) }
      bad = [{ x: 0, y: 0 }]
    }
    const value = count() - bad.length * 100
    if (!best || value > best.value) best = { plan: p, value }
    if (!bad.length && count() >= wanted * 0.7) break
  }
  return best!.plan
}
