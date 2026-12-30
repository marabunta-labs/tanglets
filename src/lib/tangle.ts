/** Gives a plan its shape: smooth ropes in millimetres, with their corkscrews, and which one goes over at each crossing. */
import { pageArea, plan, type Coil, type Plan } from './plan.ts'
import { rng } from './random.ts'
import type { Room } from './room.ts'

export type Pt = { x: number; y: number }
/** `s` is how far along the rope each point is, `dir` where it heads, and `front` how near the viewer it is inside a coil (0 outside). */
export type Strand = { from: number; to: number; pts: Pt[]; s: number[]; dir: Pt[]; front: number[]; length: number }
export type Pass = { strand: number; s: number }
export type Crossing = { over: Pass; under: Pass; at: Pt; angle: number }
/** `coils` tells where each corkscrew ended up, and how far it reaches. */
export type Tangle = { w: number; h: number; width: number; strands: Strand[]; crossings: Crossing[]; coils: { coil: Coil; at: Pt; r: number }[] }

const SAMPLES = 12 // per step of the plan

export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** Uniform cubic B-spline: it cuts corners, and is exactly straight where three points are in line, as at crossings. */
export function spline(c: Pt[], k: number, t: number): Pt {
  const u = 1 - t, a = (u * u * u) / 6, b = (3 * t * t * t - 6 * t * t + 4) / 6, d = (3 * u * u * u - 6 * u * u + 4) / 6, e = (t * t * t) / 6
  return { x: a * c[k - 1].x + b * c[k].x + d * c[k + 1].x + e * c[k + 2].x, y: a * c[k - 1].y + b * c[k].y + d * c[k + 1].y + e * c[k + 2].y }
}

/** A gentle deformation of the whole page, so that the grid is not seen. */
function waves(rand: () => number, size: number) {
  const list = Array.from({ length: 6 }, () => { const a = rand() * 2 * Math.PI, k = (2 * Math.PI) / (3 + rand() * 3); return { x: Math.cos(a) * k, y: Math.sin(a) * k, f: rand() * 2 * Math.PI } })
  const sum = (p: Pt, part: typeof list) => part.reduce((s, w) => s + Math.sin(p.x * w.x + p.y * w.y + w.f), 0) / 2
  return (p: Pt): Pt => ({ x: p.x + size * sum(p, list.slice(0, 3)), y: p.y + size * sum(p, list.slice(3)) })
}

/** If the ropes fill a shape, `depth` tells how far inside the outline a point is, and `drawing` are the points that stay along it. */
type Box = { x0: number; y0: number; x1: number; y1: number; depth?: (x: number, y: number) => number; drawing?: Set<Pt> }

/** How close to the edge a rope may go. */
const EDGE = 0.3

/** The biggest empty circles, wider than `room`, that do not overlap much. */
function gaps(ropes: Pt[][], box: Box, room: number) {
  const size = 1.5, cells = new Map<number, Pt[]>(), found: { x: number; y: number; r: number }[] = []
  for (const c of ropes.flatMap((r) => r.flatMap((p, i) => (i + 1 < r.length ? [p, lerp(p, r[i + 1], 0.5)] : [p])))) {
    const key = Math.floor(c.x / size) * 1000 + Math.floor(c.y / size), list = cells.get(key)
    if (list) list.push(c); else cells.set(key, [c])
  }
  for (let x = box.x0; x <= box.x1; x += 0.25) for (let y = box.y0; y <= box.y1; y += 0.25) {
    // the edge of the page is like a rope a bit further out
    let r = (box.depth ? box.depth(x, y) - EDGE : Math.min(x - box.x0, box.x1 - x, y - box.y0, box.y1 - y)) + 0.5
    const i = Math.floor(x / size), j = Math.floor(y / size)
    for (let a = i - 2; a <= i + 2 && r > room; a++) for (let b = j - 2; b <= j + 2; b++) for (const c of cells.get(a * 1000 + b) ?? []) r = Math.min(r, Math.hypot(c.x - x, c.y - y))
    if (r > room) found.push({ x, y, r })
  }
  found.sort((a, b) => b.r - a.r)
  return found.reduce<typeof found>((list, g) => (list.some((o) => Math.hypot(o.x - g.x, o.y - g.y) < o.r) ? list : [...list, g]), [])
}

/**
 * Lets the ropes settle: they straighten up and push each other away until the grid is gone, without
 * ever leaving a crossing. `ropes` are changed; `fixed` points at both ends of each one stay.
 * With `tight`, from 0 to 1, they come closer to each other and get longer to fill the empty places.
 * `eye` is the least radius of a loop.
 */
export function settle(ropes: Pt[][], fixed: number, crossings: [Pt, Pt][], coiled: Set<Pt>, box: Box, times: number, tight: number, thick: number, eye = 0.85) {
  const least = 0.95 - tight * (0.95 - Math.max(0.7, thick * 2.1)), room = least + 0.2 - 0.15 * tight, broad = 1.12 * Math.max(1, thick / 0.3)
  for (let n = 0; n < times; n += 8) {
    // where they were stretched, they get another point
    if (n) for (const r of ropes) for (let i = r.length - fixed; i >= fixed; i--) {
      const a = r[i - 1], b = r[i]
      if (Math.hypot(b.x - a.x, b.y - a.y) > 1.15 && !(coiled.has(a) && coiled.has(b))) {
        const p = lerp(a, b, 0.5)
        if (box.drawing?.has(a) && box.drawing.has(b)) box.drawing.add(p)
        r.splice(i, 0, p)
      }
    }
    // the rope closest to each empty place reaches into the middle of it
    if (tight && n < times * 0.75) for (const g of gaps(ropes, box, room)) {
      let best = { d: 9, r: ropes[0], i: 0 }
      for (const r of ropes) for (let i = fixed; i <= r.length - fixed; i++) {
        const a = r[i - 1], b = r[i], d = Math.hypot((a.x + b.x) / 2 - g.x, (a.y + b.y) / 2 - g.y)
        if (d < best.d && !(coiled.has(a) && coiled.has(b))) best = { d, r, i }
      }
      if (!best.i) continue
      const { r, i } = best, a = r[i - 1], b = r[i], l = least / 2 / (Math.hypot(a.x - b.x, a.y - b.y) || 1), x = (a.x - b.x) * l, y = (a.y - b.y) * l
      if (best.d < g.r + 0.6) r.splice(i, 0, lerp(a, { x: g.x + x, y: g.y + y }, 0.5), { x: g.x + x, y: g.y + y }, { x: g.x - x, y: g.y - y }, lerp({ x: g.x - x, y: g.y - y }, b, 0.5))
    }
    relax(Math.min(8, times - n))
  }

  /** A few steps with the points there are now, in plain arrays because this is where the time goes. */
  function relax(steps: number) {
    const all = ropes.flat(), id = new Map(all.map((p, i) => [p, i])), N = all.length
    const X = Float64Array.from(all, (p) => p.x), Y = Float64Array.from(all, (p) => p.y), fx = new Float64Array(N), fy = new Float64Array(N)
    const coil = Uint8Array.from(all, (p) => +coiled.has(p)), still = new Uint8Array(N), drawing = Uint8Array.from(all, (p) => +!!box.drawing?.has(p)), rope = new Int32Array(N)
    const starts = ropes.map((_, k) => ropes.slice(0, k).reduce((s, r) => s + r.length, 0))
    ropes.forEach((r, k) => r.forEach((_, i) => { rope[starts[k] + i] = k; still[starts[k] + i] = +(i < fixed || i >= r.length - fixed) }))
    // crossings each point is part of or next to, as those points are meant to be close
    const part: number[][] = all.map(() => []), arms: number[][] = [], eyes: [number, number][] = [], pairs = crossings.map(([a, b]) => [id.get(a)!, id.get(b)!])
    pairs.forEach(([a, b], c) => {
      for (const p of [a - 1, a, a + 1, b - 1, b, b + 1]) part[p].push(c)
      arms.push([a - 1, a + 1, b - 1, b + 1])
      if (rope[a] === rope[b] && Math.abs(a - b) < 9) eyes.push([Math.min(a, b), Math.max(a, b)])
    })
    // the points and the middles between them
    const P: number[] = [], Q: number[] = []
    for (let i = 0; i < N; i++) { P.push(i); Q.push(i); if (i + 1 < N && rope[i] === rope[i + 1]) { P.push(i); Q.push(i + 1) } }
    const M = P.length, U = new Float64Array(M), V = new Float64Array(M), next = new Int32Array(M), of = P.map((p, d) => (Q[d] === p ? part[p] : [...part[p], ...part[Q[d]]]))
    const x0 = box.x0 - 3, y0 = box.y0 - 3, wide = Math.ceil((box.x1 - x0 + 3) / broad), high = Math.ceil((box.y1 - y0 + 3) / broad), head = new Int32Array(wide * high)
    const add = (i: number, x: number, y: number) => { fx[i] += x; fy[i] += y }
    for (let step = 0; step < steps; step++) {
      fx.fill(0); fy.fill(0)
      for (let i = 0; i + 1 < N; i++) if (rope[i] === rope[i + 1]) {
        const a = i, b = i + 1, dx = X[b] - X[a], dy = Y[b] - Y[a], d = Math.hypot(dx, dy) || 1e-6, wrong = d > 1.2 ? d - 1.2 : d < 0.75 ? d - 0.75 : 0
        if (wrong) { const f = (wrong * 0.2) / d; add(a, dx * f, dy * f); add(b, -dx * f, -dy * f) }
        const c = i + 2
        if (c >= N || rope[c] !== rope[i]) continue
        const k = coil[b] ? 0.3 : 0.16, x = ((X[a] + X[c]) / 2 - X[b]) * k, y = ((Y[a] + Y[c]) / 2 - Y[b]) * k
        add(b, x, y); add(a, -x / 2, -y / 2); add(c, -x / 2, -y / 2)
        // no sharp turns
        const ex = X[c] - X[a], ey = Y[c] - Y[a], open = Math.hypot(ex, ey) || 1e-6
        if (open < 1.25) { const f = ((1.25 - open) * 0.3) / open; add(c, ex * f, ey * f); add(a, -ex * f, -ey * f) }
      }
      head.fill(-1)
      for (let d = 0; d < M; d++) {
        const p = P[d], q = Q[d], u = (X[p] + X[q]) / 2, v = (Y[p] + Y[q]) / 2, i = Math.floor((u - x0) / broad), j = Math.floor((v - y0) / broad)
        U[d] = u; V[d] = v
        for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let o = head[b * wide + a]; o >= 0; o = next[o]) {
          const dx = u - U[o], dy = v - V[o], l = Math.hypot(dx, dy) || 1e-6, far = coil[p] || coil[P[o]] ? broad : least
          if (l >= far || (d - o < 5 && rope[p] === rope[P[o]]) || of[d].some((c) => of[o].includes(c))) continue
          const f = (0.25 * (far - l)) / l / 2
          add(p, f * dx, f * dy); add(q, f * dx, f * dy); add(P[o], -f * dx, -f * dy); add(Q[o], -f * dx, -f * dy)
        }
        next[d] = head[j * wide + i]; head[j * wide + i] = d
      }
      // the four arms of a crossing spread, so that it stays close to a right angle
      for (const [a, b, c, d] of arms) for (const [p, q] of [[a, c], [a, d], [b, c], [b, d]]) {
        const dx = X[p] - X[q], dy = Y[p] - Y[q], l = Math.hypot(dx, dy) || 1e-6
        if (l < 1.3) { const f = (0.175 * (1.3 - l)) / l; add(p, f * dx, f * dy); add(q, -f * dx, -f * dy) }
      }
      // small loops stay open
      for (const [a, b] of eyes) {
        let x = 0, y = 0
        for (let i = a; i < b; i++) { x += X[i] / (b - a); y += Y[i] / (b - a) }
        for (let i = a; i < b; i++) { const d = Math.hypot(X[i] - x, Y[i] - y) || 1e-6, f = (Math.max(0, eye - d) * 0.5) / d; add(i, (X[i] - x) * f, (Y[i] - y) * f) }
      }
      for (let i = 0; i < N; i++) if (!still[i]) {
        const k = Math.min(1, 0.12 / (Math.hypot(fx[i], fy[i]) || 1))
        X[i] = Math.max(box.x0, Math.min(box.x1, X[i] + fx[i] * k)); Y[i] = Math.max(box.y0, Math.min(box.y1, Y[i] + fy[i] * k))
        if (!box.depth) continue
        const far = EDGE - box.depth(X[i], Y[i]), out = far > 0 ? far : drawing[i] ? Math.max(-0.15, far) : 0
        if (!out) continue
        // back in, or up to the edge, by the shortest way
        const x = box.depth(X[i] + 0.1, Y[i]) - box.depth(X[i] - 0.1, Y[i]), y = box.depth(X[i], Y[i] + 0.1) - box.depth(X[i], Y[i] - 0.1), l = Math.hypot(x, y) || 1
        X[i] += (x / l) * out; Y[i] += (y / l) * out
      }
      for (const [a, b] of pairs) { X[a] = X[b] = (X[a] + X[b]) / 2; Y[a] = Y[b] = (Y[a] + Y[b]) / 2 }
    }
    all.forEach((p, i) => { p.x = X[i]; p.y = Y[i] })
  }
}

/** Point, direction and depth at any place of a rope. */
export function along(r: Strand, s: number) {
  let lo = 0, hi = r.s.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (r.s[mid] <= s) lo = mid; else hi = mid }
  const t = (s - r.s[lo]) / (r.s[hi] - r.s[lo] || 1), d = lerp(r.dir[lo], r.dir[hi], Math.max(0, Math.min(1, t))), n = Math.hypot(d.x, d.y) || 1
  return { p: lerp(r.pts[lo], r.pts[hi], t), d: { x: d.x / n, y: d.y / n }, lo }
}

export function strand(from: number, to: number, raw: { p: Pt; front: number }[]): Strand {
  const pts = raw.map((q) => q.p), s = [0]
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const dir = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / n, y: (b.y - a.y) / n } })
  return { from, to, pts, s, dir, front: raw.map((q) => q.front), length: s[s.length - 1] }
}

/** Where the ropes cut each other or themselves. */
export function cuts(strands: Strand[], cell: number) {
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
 * @param room the shape that the ropes fill, instead of the whole page
 * @param wavy how long the ropes are left to settle; 0 keeps the straight lines of the grid, as in pipes
 */
export function tangle(p: Plan, w: number, h: number, thick: number, wavy: number, seed: number, tight = 0, room?: Room): Tangle {
  const rand = rng(seed * 7919 + 13)
  // everything is worked out in steps of the plan and stretched at the end, so that the puzzle stays the same on any page
  const W = room ? room.w : p.cols + 0.8, H = room ? room.h : p.rows + 1.8, kx = w / W, ky = h / H, lead = 0.9
  const big = Math.max(1, thick / 0.3)
  const bend = waves(rand, wavy ? 0.2 : 0)
  const top = p.ways.map((_, k) => (room ? room.ends[k] : { p: { x: ((k + 0.5) / p.n) * W, y: 0 }, d: { x: 0, y: 1 } }))
  const bottom = p.ways.map((_, k) => (room ? room.ends[p.n + k] : { p: { x: ((k + 0.5) / p.n) * W, y: H }, d: { x: 0, y: -1 } }))
  const { x: left, y: above } = room ? room.at : { x: 0.4, y: lead }

  const controls = p.ways.map((way): Pt[] => {
    const q = lead * 0.45, stem = ({ p, d }: { p: Pt; d: Pt }) => [-q, 0, q].map((l) => ({ x: p.x + d.x * l, y: p.y + d.y * l }))
    return [...stem(top[way.from]), ...way.nodes.map(([i, j]) => bend({ x: i + left, y: above + j })), ...stem(bottom[way.to]).reverse()]
  })
  // corkscrews are known by the points where they begin and end, as ropes may get more points on the way
  const spans = p.ways.map((way, k) => way.coils.map((c) => [controls[k][c.a + 3], controls[k][c.b + 3]]))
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
    // the ropes draw the outline where they go along the edge of the grid for a while; one that just touches it would get caught there,
    // and two that cross need to move freely to do it well
    const drawing = new Set<Pt>(), loose = new Set(crossed.flat())
    if (room) p.ways.forEach((way, k) => {
      const edge = way.nodes.map(([i, j]) => ![[i, j - 1], [i, j], [i - 1, j], [i - 1, j - 1]].every(([a, b]) => room.has(a, b)))
      edge.forEach((on, n) => { if (on && n && n + 1 < edge.length && edge[n - 1] && edge[n + 1]) drawing.add(controls[k][n + 3]) })
    })
    for (const c of controls) c.forEach((p, i) => { if (loose.has(p)) for (const q of [c[i - 1], p, c[i + 1]]) drawing.delete(q) })
    settle(controls, 3, crossed, coiled, room ? { x0: 0, y0: 0, x1: W, y1: H, depth: room.depth, drawing } : { x0: EDGE, y0: lead * 0.7, x1: W - EDGE, y1: H - lead * 0.7 }, wavy * (1 + 1.7 * tight), tight, thick)
  }

  const coils: Tangle['coils'] = []
  const strands = p.ways.map((way, which) => {
    const control = controls[which]
    const centre = (at: number) => spline(control, 1 + Math.min(control.length - 4, Math.floor(at)), at - Math.min(control.length - 4, Math.floor(at)))
    const total = control.length - 3
    const raw: { p: Pt; front: number }[] = [{ p: top[way.from].p, front: 0 }]
    // points are never on the corners of the plan, where crossings are, so that each one is found just once
    const plain = (from: number, to: number) => { for (let i = Math.ceil(from * SAMPLES - 0.5); (i + 0.5) / SAMPLES < to; i++) raw.push({ p: centre((i + 0.5) / SAMPLES), front: 0 }) }
    let at = 0
    for (const [n, coil] of way.coils.entries()) {
      const [first, last] = spans[which][n].map((q) => control.indexOf(q) - 1)
      // as many turns as fit, in the middle of the run
      const a0 = first + 0.3, b0 = last - 0.3, len = Math.hypot(centre(b0).x - centre(a0).x, centre(b0).y - centre(a0).y), pitch = Math.max(0.95, thick * 3.1)
      const turns = Math.max(1, Math.floor(len / pitch)), half = ((b0 - a0) / 2) * Math.min(1, (turns * pitch * (turns === 1 ? 0.8 : turns === 2 ? 1.15 : 1)) / len), from = (a0 + b0) / 2 - half, to = (a0 + b0) / 2 + half
      plain(at, from)
      const steps = turns * 32, side = rand() < 0.5 ? -1 : 1, middle = centre((a0 + b0) / 2)
      const r = Math.min(0.42 * big, turns === 1 ? 1 : half / turns)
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
    raw.push({ p: bottom[way.to].p, front: 0 })
    return strand(way.from, way.to, raw.map(({ p, front }) => ({ p: { x: p.x * kx, y: p.y * ky }, front })))
  })

  const unit = Math.min(kx, ky)
  return { w, h, width: unit * thick, strands, crossings: weave(strands, unit, rand), coils }
}

/** Finds the crossings and chooses which rope goes over at each one. */
export const weave = (strands: Strand[], unit: number, rand: () => number) => cuts(strands, unit / 3).map(({ a, b, at, angle, fa, fb }): Crossing => {
  const first = a.strand === b.strand && fa && fb ? fa > fb : rand() < 0.5
  return { over: first ? a : b, under: first ? b : a, at, angle }
})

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

export const THICKEST = 0.42

export type Settings = { n: number; cols: number; rows: number; coils: number; thick: number; tight: number; wavy: number; seed: number; room?: Room | null }

/**
 * A plan whose ropes can be told apart everywhere. `tight` goes from 0, with free space, to 1, with the page full;
 * it may come out lower if the ropes were too close.
 */
export function clearPlan({ n, cols, rows, coils, tight, wavy, seed, room, ...s }: Settings): { plan: Plan; tight: number } {
  // up to the usual thickness, changing it does not change the puzzle
  const thick = Math.max(0.3, s.thick)
  let best: { plan: Plan; tight: number; value: number } | null = null
  // shapes have less room to spare
  for (let i = 0; i < (room ? 8 : 5); i++) {
    const near = tight * Math.max(0, 1 - i * 0.15)
    let p = plan(room ?? pageArea(n, cols, rows), 0.2 - 0.15 * tight, coils, seed * 1009 + i), bad: Pt[] = []
    const count = () => p.ways.reduce((s, w) => s + w.coils.length, 0)
    const wanted = count(), turned = new Set<string>()
    for (let round = 0; round < 6; round++) {
      const t = tangle(p, room ? room.w : cols + 0.8, room ? room.h : rows + 1.8, thick, wavy, seed, near, room ?? undefined)
      bad = [...doubts(t, 1.08), ...t.strands.flatMap((r) => r.pts.filter((p, i) => (room ? room.depth(p.x, p.y) < -0.12 && r.s[i] > 1 && r.s[i] < r.length - 1 : p.x < thick / 2 || p.x > t.w - thick / 2)))]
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
    if (!best || value > best.value) best = { plan: p, tight: near, value }
    if (!bad.length && count() >= wanted * 0.7) break
  }
  return best!
}
