/** Decides how the ropes go, before giving them a shape: which way each one takes on a grid, and where it coils. */
import { rng } from './random.ts'

/** A straight run of points with nothing else around, from one to another, and the side its corkscrew turns to. */
export type Coil = { a: number; b: number; hand: 1 | -1 }
/** `nodes` are grid points, one step apart. */
export type Way = { from: number; to: number; nodes: [number, number][]; coils: Coil[] }
export type Plan = { n: number; cols: number; rows: number; ways: Way[] }

/** A point on the edge of the grid where a rope goes in or out, and the side it does it by. */
export type Gate = { i: number; j: number; side: number }
/** Which faces of the grid there are, in one piece and without holes, and the gates: first the ones to go in, then the ones to come out. */
export type Area = { cols: number; rows: number; has: (i: number, j: number) => boolean; gates: Gate[]; /** Ropes go along the edge, to draw it. */ drawn?: boolean }

// sides of a grid point
export const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3
export const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]]
/** Where a rope leaves a point with four lines, by the side it comes from: straight on, or one of the two ways of turning. */
const TURNS = [[DOWN, LEFT, UP, RIGHT], [LEFT, DOWN, RIGHT, UP], [RIGHT, UP, LEFT, DOWN]]

/** The whole page, with the gates evenly spread at the top and the bottom. */
export function pageArea(n: number, cols: number, rows: number): Area {
  const gates = [UP, DOWN].flatMap((side) => Array.from({ length: n }, (_, k) => ({ i: Math.round(((k + 0.5) / n) * cols - 1e-9), j: side === UP ? 0 : rows, side })))
  return { cols, rows, has: (i, j) => i >= 0 && j >= 0 && i < cols && j < rows, gates }
}

/** The points of the grid around an area, clockwise, from the first of its faces in reading order. */
export function rim(has: Area['has'], i: number, j: number): [number, number][] {
  const out: [number, number][] = []
  let x = i, y = j, side = RIGHT
  do {
    out.push([x, y])
    x += STEP[side][0]; y += STEP[side][1]
    // the faces around the point: the one ahead at the right hand goes with each side, and the one at the left is the one before
    const around = [[x, y - 1], [x, y], [x - 1, y], [x - 1, y - 1]], [a, b] = around[side], [c, d] = around[(side + 3) % 4]
    if (!has(a, b)) side = (side + 1) % 4
    else if (has(c, d)) side = (side + 3) % 4
  } while (x !== i || y !== j)
  return out
}

/** `back` tells the ropes that return to the side they come from: 1 at the start, -1 at the end. */
type Trace = { ways: { from: number; to: number; back: number; nodes: number[]; edges: number[] }[]; loops: number[][]; owner: Map<number, number> }

/**
 * The faces of the grid get one of two colours and ropes run along the borders between them, so they never end halfway.
 * A chessboard uses every line; each face that changes colour (`loose`) leaves more room.
 */
function attempt(area: Area, loose: number, coils: number, rand: () => number, check: boolean) {
  const { cols, rows, gates } = area, n = gates.length / 2
  const face = Array.from({ length: cols }, (_, i) => Array.from({ length: rows }, (_, j) => (i + j + +(rand() < loose)) % 2))

  const W = cols + 1, at = (i: number, j: number) => j * W + i
  // every line has the number of its left or upper point: across × 2, down × 2 + 1; the ones that come in and go out are negative
  const gate = new Map(gates.map((g, k) => [at(g.i, g.j) * 4 + g.side, -1 - k])), exits = new Map(gates.slice(n).map((g, k) => [at(g.i, g.j), -1 - n - k]))
  // around the area there are two colours too, that change at each gate
  const beyond = new Map<number, number>(), rimmed = new Set<string>()
  {
    const first = Array.from({ length: cols * rows }, (_, k) => k).find((k) => area.has(k % cols, Math.floor(k / cols)))!, open = new Set(gates.map((g) => at(g.i, g.j)))
    rim(area.has, first % cols, Math.floor(first / cols)).reduce((colour, [i, j], k, all) => {
      const [x, y] = all[(k + 1) % all.length], now = open.has(at(i, j)) ? 1 - colour : colour
      beyond.set(at(Math.min(i, x), Math.min(j, y)) * 2 + +(x === i), now)
      if (area.drawn) {
        // going round clockwise, the face is at the right hand
        const [a, b] = x > i ? [i, j] : y > j ? [i - 1, j] : x < i ? [x, j - 1] : [i, y]
        face[a][b] = 1 - now
        rimmed.add(`${a},${b}`)
      }
      return now
    }, 0)
  }
  // coils need a line on its own, two faces wide
  // lines each row can lose, if all the ropes have to go through it
  const whole = Array.from({ length: cols * rows }, (_, k) => area.has(k % cols, Math.floor(k / cols))).every(Boolean), spare = Array.from({ length: rows }, () => (whole ? cols - n : Infinity))
  const taken = new Set<string>(), runs: { across: boolean; i: number; j: number; len: number }[] = []
  for (let tries = 0; runs.length < coils && tries < coils * 30; tries++) {
    const across = rand() < 0.5, len = Math.min(3 + Math.floor(rand() * 2.5), (across ? cols : rows) - 1)
    const i = Math.floor(rand() * (cols - (across ? len : 2) + 1)), j = Math.floor(rand() * (rows - (across ? 2 : len) + 1))
    if (i < 0 || j < 0 || (across ? j + 2 > rows : i + 2 > cols)) continue
    const cells = Array.from({ length: len * 2 }, (_, k) => (across ? [i + (k >> 1), j + (k & 1)] : [i + (k & 1), j + (k >> 1)]))
    if (cells.some(([a, b]) => taken.has(`${a},${b}`) || rimmed.has(`${a},${b}`) || !area.has(a, b))) continue
    if (across && Math.min(spare[j], spare[j + 1]) < len - 1) continue
    if (across) { spare[j] -= len - 1; spare[j + 1] -= len - 1 }
    const first = +(rand() < 0.5)
    cells.forEach(([a, b], k) => { taken.add(`${a},${b}`); face[a][b] = (first + k) % 2 })
    runs.push({ across, i, j, len })
  }

  const on = new Set<number>()
  const trail = () => {
    on.clear()
    const line = (e: number, a: number, b: number, c: number, d: number) => {
      const p = area.has(a, b), q = area.has(c, d)
      if ((p || q) && (p ? face[a][b] : beyond.get(e)) !== (q ? face[c][d] : beyond.get(e))) on.add(e)
    }
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      if (i < cols) line(at(i, j) * 2, i, j - 1, i, j)
      if (j < rows) line(at(i, j) * 2 + 1, i - 1, j, i, j)
    }
  }
  const edge = (v: number, side: number) => {
    const i = v % W, j = (v - i) / W, out = gate.get(v * 4 + side)
    if (out !== undefined) return out
    if (side === UP) return j ? (v - W) * 2 + 1 : null
    if (side === DOWN) return j < rows ? v * 2 + 1 : null
    return side === RIGHT ? (i < cols ? v * 2 : null) : i ? (v - 1) * 2 : null
  }
  // n separate ways down, found one by one (maximum flow): each may undo a step of the ones before
  const flow = new Map<number, number>()
  const down = (side: number) => (side === RIGHT || side === DOWN ? 1 : -1)
  /** Null if all the ropes get through; otherwise, the points where one of them is trapped. */
  const trapped = () => {
    flow.clear()
    for (let k = 0; k < n; k++) {
      const start = at(gates[k].i, gates[k].j), from = new Map<number, [number, number] | null>([[start, null]]), queue = [start]
      let end: number | undefined
      for (const v of queue) {
        const out = exits.get(v)
        if (out !== undefined && !flow.has(out)) { end = v; flow.set(out, 1); break }
        for (const side of [0, 1, 2, 3]) {
          const e = edge(v, side)
          if (e === null || e < 0 || !on.has(e) || flow.get(e) === down(side)) continue
          const to = v + STEP[side][0] + STEP[side][1] * W
          if (!from.has(to)) { from.set(to, [v, side]); queue.push(to) }
        }
      }
      if (end === undefined) return from
      for (let step = from.get(end); step; step = from.get(step[0])) { const e = edge(step[0], step[1])!; flow.set(e, (flow.get(e) ?? 0) + down(step[1])) }
    }
    return null
  }
  // with every line there is: if they do not get through like this, there is no way
  if (check) {
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      if (area.has(i, j) || area.has(i, j - 1)) on.add(at(i, j) * 2)
      if (area.has(i, j) || area.has(i - 1, j)) on.add(at(i, j) * 2 + 1)
    }
    if (trapped()) throw new Error('no plan')
  }
  trail()
  for (let i = 0, inside = trapped(); inside; inside = trapped()) {
    if (++i > 80) return null
    // change a face on the edge of the trap that opens more lines than it closes
    const open: [number, number][] = []
    for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
      if (taken.has(`${a},${b}`) || !area.has(a, b)) continue
      const v = at(a, b)
      const gain = [[v, v + 1, v * 2], [v, v + W, v * 2 + 1], [v + W, v + W + 1, (v + W) * 2], [v + 1, v + W + 1, (v + 1) * 2 + 1]].reduce((s, [p, q, e]) => s + (inside!.has(p) === inside!.has(q) ? 0 : on.has(e) ? -1 : 1), 0)
      if (gain > 0) open.push([a, b])
    }
    if (!open.length) return null
    const [a, b] = open[Math.floor(rand() * open.length)]
    face[a][b] = 1 - face[a][b]
    trail()
  }
  const has = (e: number | null) => e !== null && (e < 0 || on.has(e))
  const four: number[] = []
  const turn = new Map<number, number>()
  for (let v = 0; v < W * (rows + 1); v++) if ([0, 1, 2, 3].every((s) => has(edge(v, s)))) { four.push(v); turn.set(v, 0) }

  const leave = (v: number, side: number) => {
    const t = turn.get(v)
    return t !== undefined ? TURNS[t][side] : [0, 1, 2, 3].find((s) => s !== side && has(edge(v, s)))!
  }
  const walk = (v: number, side: number, stop: number | null) => {
    const nodes = [v], edges: number[] = []
    for (;;) {
      const out = leave(v, side), e = edge(v, out)!
      edges.push(e)
      if (e < 0 || e === stop) return { nodes, edges, end: e }
      v += STEP[out][0] + STEP[out][1] * W
      side = (out + 2) % 4
      nodes.push(v)
    }
  }
  const trace = (): Trace => {
    const owner = new Map<number, number>(), ways: Trace['ways'] = [], loops: number[][] = []
    const seen = new Set<number>()
    for (let k = 0; k < 2 * n; k++) {
      if (seen.has(-1 - k)) continue
      const { nodes, edges, end } = walk(at(gates[k].i, gates[k].j), gates[k].side, null)
      const last = -1 - end, id = ways.length
      seen.add(-1 - k).add(end)
      for (const e of [-1 - k, ...edges]) owner.set(e, id)
      ways.push({ from: k % n, to: last % n, back: k < n !== last < n ? 0 : k < n ? 1 : -1, nodes, edges })
    }
    for (const e of on) if (!owner.has(e)) {
      const v = e >> 1, { edges } = walk(e & 1 ? v + W : v + 1, e & 1 ? UP : LEFT, e)
      loops.push(edges)
      for (const x of edges) owner.set(x, -loops.length)
    }
    return { ways, loops, owner }
  }
  /** The ropes that meet at a point. */
  const pair = (t: Trace, v: number): [number, number | undefined] => { const o = [0, 1, 2, 3].map((side) => t.owner.get(edge(v, side)!)!); return [o[0], o.find((x) => x !== o[0])] }
  const sound = (t: Trace) => !t.loops.length && t.ways.every((w) => !w.back)

  // follow them at the points with four lines, straight on if possible
  for (const v of four) {
    const goes = [0, 1, 2, 3].map((side) => { const e = edge(v, side)!; return e < 0 ? (e < -n ? 1 : -1) : (flow.get(e) ?? 0) * down(side) }) // 1 leaves, -1 arrives
    turn.set(v, [0, 1, 2].find((t) => [0, 1, 2, 3].every((side) => goes[side] + goes[TURNS[t][side]] === 0))!)
  }
  // what is left are closed rings: join each one to a rope
  let now = trace()
  while (now.loops.length) {
    const v = four.find((v) => { const [a, b] = pair(now, v); return b !== undefined && (a < 0 || b < 0) })
    if (v === undefined) for (const e of now.loops[0]) on.delete(e) // nothing touches it
    else turn.set(v, (turn.get(v)! + 1 + Math.floor(rand() * 2)) % 3)
    now = trace()
  }

  const score = (t: Trace) => {
    const met = t.ways.map(() => new Set<number>())
    let crossed = 0
    for (const v of four) if (!turn.get(v)) { crossed++; const [a, b] = pair(t, v); if (b !== undefined) { met[a].add(b); met[b].add(a) } }
    const len = t.ways.map((w) => w.edges.length)
    return 2.5 * (Math.min(...len) / Math.max(...len)) + Math.min(...met.map((m) => m.size)) / Math.max(1, n - 1) + 1.2 * (crossed / Math.max(1, four.length)) - 0.6 * (t.ways.filter((w) => w.from === w.to).length / n)
  }
  // two ropes that meet can swap what is left of their way: keep what makes them more alike in length and more mixed
  let best = score(now)
  for (let i = 0; i < 160 && four.length; i++) {
    const v = four[Math.floor(rand() * four.length)], old = turn.get(v)!
    turn.set(v, (old + 1 + Math.floor(rand() * 2)) % 3)
    const next = trace(), s = sound(next) ? score(next) : -1
    if (s > best) { best = s; now = next } else turn.set(v, old)
  }

  const ways = now.ways.map((w): Way => {
    const nodes = w.nodes.map((v): [number, number] => [v % W, Math.floor(v / W)])
    const coils: Coil[] = []
    for (const r of runs) {
      const first = r.across ? at(r.i, r.j + 1) * 2 : at(r.i + 1, r.j) * 2 + 1
      const k = w.edges.indexOf(first), last = w.edges.indexOf(first + (r.len - 1) * (r.across ? 2 : W * 2))
      if (k >= 0 && last >= 0) coils.push({ a: Math.min(k, last), b: Math.max(k, last) + 1, hand: rand() < 0.5 ? 1 : -1 })
    }
    return { from: w.from, to: w.to, nodes, coils: coils.sort((x, y) => x.a - y.a) }
  })
  return { score: best, plan: { n, cols, rows, ways } as Plan }
}

/**
 * @param loose 0 fills the page with ropes; 0.3 leaves many gaps
 * @param coils how many corkscrews to try to fit
 */
export function plan(area: Area, loose: number, coils: number, seed: number): Plan {
  const rand = rng(seed)
  let best: ReturnType<typeof attempt> = null
  // with fewer coils each time, in case there is no room for so many
  for (let i = 0, good = 0; good < 5 && (i < 40 || !best); i++) {
    const a = attempt(area, loose, Math.max(0, coils - Math.floor(i / (area.drawn ? 4 : 10))), rand, !i && !!area.drawn)
    if (a) good++
    if (a && (!best || a.score > best.score)) best = a
    // there may be no way for so many through a narrow shape
    if (i > (area.drawn ? 30 : 400)) throw new Error('no plan')
  }
  return best!.plan
}
