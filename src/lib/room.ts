/** Gets a silhouette ready for the ropes to fill it: a grid inside, places for the ends around it and how far everything is from the outline. */
import { prune, type Mask } from './mask.ts'
import { DOWN, LEFT, RIGHT, rim, STEP, UP, type Area } from './plan.ts'
import { clearPlan, type Pt, type Settings } from './tangle.ts'

/** Everything in steps of the grid, from the corner of the box around the outline. Grid point 0,0 is at `at`. */
export type Room = Area & {
  w: number
  h: number
  at: Pt
  outline: Pt[]
  /** Where each rope ends, a bit out of the outline, and which way it goes in: the starts and then the others. */
  ends: { p: Pt; d: Pt }[]
  /** Widest thing that fits at the ends. */
  mark: number
  /** How far inside the outline a point is; negative outside. */
  depth: (x: number, y: number) => number
}

/** How much of each rope is out of the outline, and the most there can be from there to what it has at its end. */
const STUB = 0.6
export const GAP = 0.25

/** The faces of the grid that are in the shape for the most part, in one piece, without holes or faces that touch only by a corner. */
function faces(share: number[][]): boolean[][] {
  const cols = share.length, rows = share[0].length
  const on = share.map((c) => c.map((v) => v >= 0.5))
  const get = (i: number, j: number) => !!on[i]?.[j]
  /** The biggest piece of what is `value`, or the one that goes around everything. */
  const piece = (value: boolean, around: boolean) => {
    const seen = new Set<number>(), m = +around, key = (i: number, j: number) => (j + 1) * (cols + 2) + i + 1
    let best: [number, number][] = []
    for (let i = -m; i < cols + m; i++) for (let j = -m; j < rows + m; j++) {
      if (seen.has(key(i, j)) || get(i, j) !== value) continue
      const list: [number, number][] = [[i, j]]
      seen.add(key(i, j))
      for (const [a, b] of list) for (const [x, y] of STEP) {
        const c = a + x, d = b + y
        if (c < -m || d < -m || c >= cols + m || d >= rows + m || seen.has(key(c, d)) || get(c, d) !== value) continue
        seen.add(key(c, d)); list.push([c, d])
      }
      if (around) return list
      if (list.length > best.length) best = list
    }
    return best
  }
  for (let again = true; again;) {
    again = false
    for (let i = 0; i + 1 < cols; i++) for (let j = 0; j + 1 < rows; j++) {
      const a = get(i, j), b = get(i + 1, j)
      if (a === b || get(i, j + 1) !== b || get(i + 1, j + 1) !== a) continue
      const [p, q] = a ? [[i + 1, j], [i, j + 1]] : [[i, j], [i + 1, j + 1]], [x, y] = share[p[0]][p[1]] > share[q[0]][q[1]] ? p : q
      on[x][y] = again = true
    }
  }
  const keep = piece(true, false)
  on.forEach((c) => c.fill(false))
  for (const [i, j] of keep) on[i][j] = true
  const out = new Set(piece(false, true).map(([i, j]) => `${i},${j}`))
  return on.map((c, i) => c.map((_, j) => !out.has(`${i},${j}`)))
}

/**
 * @param n how many ropes
 * @param size about how many faces the grid has
 * @returns null if there is no place for so many ends
 */
export function roomFor(whole: Mask, n: number, size: number): Room | null {
  // no rope fits in what is thinner than most of a face
  const px = Math.sqrt(whole.on.reduce((a, b) => a + b, 0) / size), mask = prune(whole, Math.floor(px * 0.4), Math.round(px))
  if (!mask) return null
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < mask.w && y < mask.h && mask.on[y * mask.w + x] === 1
  const first = mask.on.indexOf(1)
  // the outline without the steps of the pixels, every fifth of a face
  const edge = rim(on, first % mask.w, Math.floor(first / mask.w)), count = Math.max(40, Math.round(edge.length / (px * 0.25))), half = Math.max(1, Math.round(px * 0.12))
  const raw = Array.from({ length: count }, (_, k): Pt => {
    const m = Math.round((k * edge.length) / count), sum = [0, 0]
    for (let i = -half; i <= half; i++) { const e = edge[(m + i + edge.length) % edge.length]; sum[0] += e[0]; sum[1] += e[1] }
    return { x: sum[0] / (2 * half + 1) / px, y: sum[1] / (2 * half + 1) / px }
  })
  const x0 = Math.min(...raw.map((p) => p.x)), y0 = Math.min(...raw.map((p) => p.y)), w = Math.max(...raw.map((p) => p.x)) - x0, h = Math.max(...raw.map((p) => p.y)) - y0
  const outline = raw.map((p) => ({ x: p.x - x0, y: p.y - y0 }))

  const cols = Math.max(1, Math.round(w)), rows = Math.max(1, Math.round(h)), at = { x: (w - cols) / 2, y: (h - rows) / 2 }
  const share = Array.from({ length: cols }, () => Array<number>(rows).fill(0))
  for (let y = 0; y < mask.h; y++) for (let x = 0; x < mask.w; x++) if (on(x, y)) {
    const i = Math.floor(x / px - x0 - at.x), j = Math.floor(y / px - y0 - at.y)
    if (i >= 0 && j >= 0 && i < cols && j < rows) share[i][j] += 1 / (px * px)
  }
  const cells = faces(share), has = (i: number, j: number) => !!cells[i]?.[j]

  const inside = (x: number, y: number) => on(Math.floor((x + x0) * px), Math.floor((y + y0) * px))
  const exact = (x: number, y: number) => {
    let best = Infinity
    for (let i = 0; i < count; i++) {
      const a = outline[i], b = outline[(i + 1) % count], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      best = Math.min(best, (a.x + dx * t - x) ** 2 + (a.y + dy * t - y) ** 2)
    }
    return Math.sqrt(best) * (inside(x, y) ? 1 : -1)
  }

  // ---------- the ends ----------
  const out = outline.map((_, i) => { const a = outline[(i - 3 + count) % count], b = outline[(i + 3) % count], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.y - a.y) / l, y: (a.x - b.x) / l } })
  const left = outline.reduce((b, p, i) => (p.x < outline[b].x ? i : b), 0), order = Array.from({ length: count }, (_, k) => (left + k) % count)
  // not at a narrow tip, where there is no room for the rope that comes in and the one that goes round
  const wide = order.filter((i) => exact(outline[i].x - out[i].x * 1.3, outline[i].y - out[i].y * 1.3) > 0.8)
  let chosen: { list: number[]; r: number } | null = null
  // the starts look up and the others down; the biggest that fit, and as far apart as they can
  for (const [slope, least] of [[0.8, 0.065], [0.5, 0.055], [0.1, 0.03], [-2, 0.03]]) for (let r = Math.sqrt(w * h) * 0.1; !chosen && r > Math.sqrt(w * h) * least; r *= 0.9) {
    const centre = (i: number) => ({ x: outline[i].x + out[i].x * (STUB + GAP + r), y: outline[i].y + out[i].y * (STUB + GAP + r) })
    const free = (slope < 0 ? order : wide).filter((i) => { const c = centre(i); return exact(c.x, c.y) < -r * 1.02 })
    // two ropes that come in side by side need room for both, also at a corner
    const apart = (a: number, b: number) => { const p = centre(a), q = centre(b), far = Math.hypot(outline[a].x - outline[b].x, outline[a].y - outline[b].y); return far < 1.5 ? 0 : Math.hypot(p.x - q.x, p.y - q.y) }
    const pick = (list: number[], others: number[]) => {
      const able = list.filter((i) => others.every((o) => apart(i, o) > r * 2.15))
      const take = (far: number) => able.reduce<number[]>((l, i) => (l.length < n && l.every((o) => apart(i, o) > far) ? [...l, i] : l), [])
      let best = take(r * 2.15), low = r * 2.15, high = w + h
      if (best.length < n) return null
      for (let k = 0; k < 12; k++) { const mid = (low + high) / 2, l = take(mid); if (l.length < n) high = mid; else { low = mid; best = l } }
      return best
    }
    const starts = pick(free.filter((i) => -out[i].y > slope && outline[i].y < h * 0.65), [])
    const ends = starts && pick(free.filter((i) => out[i].y > slope && outline[i].y > h * 0.35).reverse(), starts)
    if (ends) chosen = { list: [starts, ends].flatMap((l) => l.sort((a, b) => centre(a).x - centre(b).x)), r }
  }
  if (!chosen) return null
  const { list, r } = chosen

  const start = Array.from({ length: cols * rows }, (_, k) => ({ i: k % cols, j: Math.floor(k / cols) })).find(({ i, j }) => has(i, j))
  // nothing but thin lines
  if (!start) return null
  // each one goes to a point of the edge of the grid, in the same order around it
  const ring = rim(has, start.i, start.j).map(([i, j]) => ({ i, j, sides: [UP, RIGHT, DOWN, LEFT].filter((s) => { const near = [[i, j - 1], [i, j], [i - 1, j], [i - 1, j - 1]]; return !has(near[s][0], near[s][1]) && !has(near[(s + 3) % 4][0], near[(s + 3) % 4][1]) }) })).filter((v) => v.sides.length)
  if (ring.length < 2 * n) return null
  const turn = list.map((_, k) => k).sort((a, b) => order.indexOf(list[a]) - order.indexOf(list[b]))
  const cost = (k: number, v: { i: number; j: number }) => (outline[list[k]].x - v.i - at.x) ** 2 + (outline[list[k]].y - v.j - at.y) ** 2
  let best: { sum: number; to: number[] } | null = null
  // the first one is tried at the points around it, and the rest follow
  for (const from of ring.map((_, i) => i).sort((a, b) => cost(turn[0], ring[a]) - cost(turn[0], ring[b])).slice(0, 5)) {
    let row = ring.map((_, i) => ({ sum: i ? Infinity : cost(turn[0], ring[from]), to: [0] }))
    for (const k of turn.slice(1)) {
      let before = { sum: Infinity, to: [] as number[] }
      row = ring.map((_, i) => { const now = { sum: before.sum + cost(k, ring[(from + i) % ring.length]), to: [...before.to, i] }; if (row[i].sum < before.sum) before = row[i]; return now })
    }
    const last = row.reduce((a, b) => (b.sum < a.sum ? b : a))
    if (!best || last.sum < best.sum) best = { sum: last.sum, to: last.to.map((i) => (from + i) % ring.length) }
  }
  const gates = list.map((o, k) => {
    const v = ring[best!.to[turn.indexOf(k)]], toward = (s: number) => STEP[s][0] * out[o].x + STEP[s][1] * out[o].y
    return { i: v.i, j: v.j, side: v.sides.reduce((a, b) => (toward(b) > toward(a) ? b : a)) }
  })

  // ---------- distances ----------
  // worked out beforehand, as they are needed all the time
  const M = 1.5, Q = 6, nx = Math.ceil((w + 2 * M) * Q) + 2, ny = Math.ceil((h + 2 * M) * Q) + 2, field = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[j * nx + i] = exact(i / Q - M, j / Q - M)
  const depth = (x: number, y: number) => {
    const u = Math.max(0, Math.min(nx - 1.001, (x + M) * Q)), v = Math.max(0, Math.min(ny - 1.001, (y + M) * Q)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * nx + i
    return (field[o] * (1 - a) + field[o + 1] * a) * (1 - b) + (field[o + nx] * (1 - a) + field[o + nx + 1] * a) * b
  }
  return { cols, rows, has, gates, drawn: true, w, h, at, outline, depth, mark: 2 * r, ends: list.map((i) => ({ p: { x: outline[i].x + out[i].x * STUB, y: outline[i].y + out[i].y * STUB }, d: { x: -out[i].x, y: -out[i].y } })) }
}

/** Ropes that fill a shape with about so many `faces`; null if so many do not fit. */
export function fill(mask: Mask, faces: number, settings: Omit<Settings, 'room' | 'cols' | 'rows'>) {
  // where the shape is narrow, thinner ropes may get through, up to a point
  for (const more of [1, 1.6, 2.5]) {
    if (faces * more > 400) break
    const room = roomFor(mask, settings.n, faces * more)
    if (room) try { return { room, ...clearPlan({ ...settings, cols: room.cols, rows: room.rows, room }) } } catch { /* no way for all of them */ }
  }
  return null
}
