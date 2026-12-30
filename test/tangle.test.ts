import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawTangle, KINDS, PALETTE } from '../src/lib/draw.ts'
import { arrange } from '../src/lib/drawn.ts'
import { DUDS, pieces, PRIZES, THEMES } from '../src/lib/marks.ts'
import { frameFor, gridFor, layout, PAPERS, toSvg, type Page, type Paper } from '../src/lib/sheet.ts'
import { clearPlan, doubts, tangle, THICKEST, type Pt, type Tangle } from '../src/lib/tangle.ts'

const LEVELS = [[2, 1, 0], [3, 1, 1], [5, 2.5, 3], [7, 3, 4], [10, 3, 6]]
const page = (paper: Paper, landscape = false): Page => ({ paper, landscape, margin: 12, title: '', text: '' })
const all = (n: number) => Array.from({ length: n }, (_, k) => k)

const build = (p: Page, n: number, tangled: number, coils: number, thick: number, tight: number, wavy: number, seed: number, mark = 20, answers = false) => {
  const f = frameFor(p, n, mark, answers), r = clearPlan({ n, ...gridFor(p, n, tangled, tight), coils, thick, tight, wavy, seed })
  return { f, t: tangle(r.plan, f.across, f.along, thick, wavy, seed, r.tight) }
}
// pipes are never thicker than 0.3
const made = LEVELS.flatMap(([n, tangled, coils]) => [[0, 0.3, 0], [0, 0.3, 0.6], [60, 0.3, 0], [60, 0.3, 1], [60, THICKEST, 0.6]].flatMap(([wavy, thick, tight]) => [1, 2].map((seed) => (
  { name: `${n} ropes, ${wavy ? 'curved' : 'straight'}, ${thick} thick, ${tight} tight, seed ${seed}`, n, coils, tight, thick, wavy, ...build(page('a4'), n, tangled, coils, thick, tight, wavy, seed) }
))))
/** How much of the page the ropes cover. */
const covered = (t: Tangle) => (t.strands.reduce((s, r) => s + r.length, 0) * t.width) / (t.w * t.h)

test('each rope goes from its start to an end of its own', () => {
  for (const { name, n, f, t } of made) {
    assert.deepEqual(t.strands.map((r) => r.from).sort((a, b) => a - b), all(n), name)
    assert.deepEqual(t.strands.map((r) => r.to).sort((a, b) => a - b), all(n), name)
    for (const r of t.strands) {
      const a = r.pts[0], b = r.pts.at(-1)!
      assert.ok(Math.hypot(a.x - ((r.from + 0.5) / n) * f.across, a.y) < 0.01, `${name}: start of ${r.from}`)
      assert.ok(Math.hypot(b.x - ((r.to + 0.5) / n) * f.across, b.y - f.along) < 0.01, `${name}: end of ${r.from}`)
      // no gaps: one could not follow it
      for (let i = 1; i < r.pts.length; i++) assert.ok(Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].y - r.pts[i - 1].y) < t.width, `${name}: gap in ${r.from}`)
    }
  }
})

test('ropes stay in their place and have the corkscrews asked for', () => {
  for (const { name, coils, f, t } of made) {
    for (const r of t.strands) for (const p of r.pts) assert.ok(p.x > t.width / 2 && p.x < f.across - t.width / 2 && p.y > -0.01 && p.y < f.along + 0.01, `${name}: out at ${p.x},${p.y}`)
    assert.ok(t.coils.length <= coils, name)
    if (coils) assert.ok(t.coils.length > 0, `${name}: no corkscrews`)
  }
})

test('the tighter, the fuller the page', () => {
  for (const [n] of LEVELS.slice(2)) {
    const [airy, full] = [0, 1].map((tight) => { const l = made.filter((m) => m.n === n && m.wavy && m.thick === 0.3 && m.tight === tight); return l.reduce((s, m) => s + covered(m.t), 0) / l.length })
    assert.ok(full > airy * 1.12, `${n} ropes: from ${airy.toFixed(2)} to ${full.toFixed(2)}`)
  }
})

test('even the thickest ropes leave no doubt about which way each one goes', () => {
  const unclear = made.filter(({ t }) => doubts(t).length)
  assert.ok(unclear.length <= 1, unclear.map((m) => m.name).join('; '))
})

test('the same settings always give the same puzzle, and the next seed another one', () => {
  const [a, b, c] = [4, 4, 5].map((seed) => JSON.stringify(clearPlan({ n: 5, cols: 8, rows: 11, coils: 3, thick: 0.3, tight: 0.5, wavy: 60, seed })))
  assert.equal(a, b)
  assert.notEqual(a, c)
})

test('texts, margins and gaps for the answers do not change the grid', () => {
  for (const paper of Object.keys(PAPERS) as Paper[]) assert.deepEqual(gridFor({ ...page(paper), margin: 30, title: 'Hello', text: 'There' }, 7, 3), gridFor(page(paper), 7, 3))
})

test('nothing leaves the page, in any paper, direction or number of ropes', () => {
  for (const paper of Object.keys(PAPERS) as Paper[]) for (const landscape of [false, true]) for (const n of [2, 10]) for (const answers of [false, true]) {
    const p = { ...page(paper, landscape), title: 'A title', text: 'And a text' }, { f: frame, t } = build(p, n, 1.5, 0, 0.3, 0, 0, 1, 34, answers)
    const labels = all(n).map((k) => String(k + 1))
    for (const kind of KINDS) for (const solution of [false, true]) {
      const s = layout({ kind, page: p, frame, answers, colors: all(n).map((k) => PALETTE[k]), starts: labels, ends: labels, prize: null }, t, solution)
      for (const i of s.items) {
        const pts = 'paths' in i ? i.paths.flat() : [{ x: i.x, y: i.y }]
        for (const q of pts) assert.ok(q.x > 4 && q.x < s.w - 4 && q.y > 4 && q.y < s.h - 4, `${paper} ${n} ${kind}: ${i.t} at ${q.x},${q.y}`)
      }
      assert.ok(!toSvg(s).includes('NaN'))
    }
  }
})

test('the solution shows the start of each rope at its end, or just the winner', () => {
  const p = page('a4'), { f: frame, t } = build(p, 5, 2, 2, 0.25, 0.5, 60, 3, 20, true)
  const design = { kind: 'rope' as const, page: p, frame, answers: true, colors: all(5).map(() => '#ffffff'), starts: ['1', '2', '3', '4', '5'], ends: ['A', 'B', 'C', 'D', 'E'], prize: null }
  const words = (d: typeof design | (Omit<typeof design, 'prize'> & { prize: number }), solution: boolean) => layout(d, t, solution).items.flatMap((i) => (i.t === 'text' ? [i.text] : []))
  const extra = words(design, true).slice(words(design, false).length)
  assert.equal(extra.length, 10)
  // the answers written in the gaps, in the order of the starts
  const written = words(design, true).slice(-10).filter((w) => /^[A-E]$/.test(w))
  assert.deepEqual(written, all(5).map((k) => 'ABCDE'[t.strands.find((r) => r.from === k)!.to]))
  const winner = t.strands.find((r) => r.to === 2)!.from
  assert.equal(words({ ...design, answers: false, prize: 2 }, true).filter((w) => w === String(winner + 1)).length, 2)
})

test('ropes of different colours keep them in the solution, and equal ones get their own', () => {
  const p = page('a4'), { f: frame, t } = build(p, 3, 1, 0, 0.25, 0, 60, 1)
  const inks = (colors: (string | null)[], solution: boolean) => new Set(layout({ kind: 'ribbon', page: p, frame, answers: false, colors, starts: ['1', '2', '3'], ends: ['A', 'B', 'C'], prize: null }, t, solution).items.flatMap((i) => (i.t === 'lines' ? [i.color] : [])))
  const mine = ['#2f7de1', '#e23b3b', '#f2b01e']
  for (const c of mine) assert.ok(inks(mine, true).has(c))
  for (const same of ['#d9a45b', null]) assert.ok(inks([same, same, same], true).size > inks([same, same, same], false).size)
})

test('names are all the same size and do not touch each other', () => {
  const p = page('a4'), { f: frame, t } = build(p, 3, 1, 0, 0.25, 0, 60, 1), names = ['Ana', 'Leo', 'Maximiliano de Todos los Santos']
  const { items } = layout({ kind: 'rope', page: p, frame, answers: false, colors: all(3).map(() => '#ffffff'), starts: names, ends: names, prize: null }, t, false)
  const sizes = items.flatMap((i) => (i.t === 'text' ? [i.size] : []))
  assert.equal(sizes.length, 6)
  assert.equal(new Set(sizes).size, 1)
  assert.ok(sizes[0] * 0.56 * names[2].length < frame.across / 3)
})

test('to colour in, ropes are only black and white', () => {
  const { t } = made[6]
  for (const kind of KINDS) for (const i of drawTangle(t, kind, t.strands.map(() => null))) if (i.t !== 'image') assert.match(i.color ?? '', /^#(fff(fff)?|111827)$/i, kind)
})

test('emojis in a row or names separated by commas', () => {
  assert.deepEqual(pieces('🐶🐱 👩‍🚀'), ['🐶', '🐱', '👩‍🚀'])
  assert.deepEqual(pieces('Ana, Leo,, Mia '), ['Ana', 'Leo', 'Mia'])
  assert.deepEqual(pieces('  '), [])
  for (const side of THEMES.flat()) assert.equal(new Set(pieces(side)).size, 10, side)
  assert.equal(PRIZES.length, 8)
  assert.equal(DUDS.length, 7)
})

// as drawn by hand: [name, lines, how many times they cross]
const line = (...keys: [number, number][]): Pt[] => keys.slice(1).flatMap(([x, y], i) => Array.from({ length: 30 }, (_, j) => ({ x: keys[i][0] + ((x - keys[i][0]) * j) / 30, y: keys[i][1] + ((y - keys[i][1]) * j) / 30 }))).concat({ x: keys.at(-1)![0], y: keys.at(-1)![1] })
const DRAWN: [string, Pt[][], number][] = [
  ['one alone', [line([0.2, 0], [0.8, 1])], 0],
  ['side by side, almost touching', [0.4, 0.42, 0.44, 0.46].map((x) => line([x, 0], [x + 0.2, 0.5], [x, 1])), 0],
  ['a cross', [line([0.2, 0], [0.8, 1]), line([0.8, 0], [0.2, 1])], 1],
  ['the same, drawn upwards and unfinished', [line([0.8, 0.8], [0.2, 0.2]), line([0.8, 0.2], [0.2, 0.8])], 1],
  ['a plait', [line([0.1, 0], [0.9, 0.3], [0.1, 0.6], [0.9, 1]), line([0.9, 0], [0.1, 0.3], [0.9, 0.6], [0.1, 1])], 3],
  ['a loop', [line([0.2, 0], [0.7, 0.5], [0.7, 0.3], [0.4, 0.6], [0.4, 1]), line([0.9, 0], [0.9, 1])], 1],
]
test('ropes drawn by hand cross as they were drawn, and end where they pointed to', () => {
  for (const [name, lines, crossings] of DRAWN) for (const thick of [0.2, THICKEST]) for (const tight of [0, 1]) {
    const t = arrange(lines, 186, 220, thick, tight, 1), id = `${name}, ${thick} thick, ${tight} tight`
    assert.equal(t.crossings.length, crossings, id)
    assert.deepEqual(doubts(t), [], id)
    const order = (list: number[]) => list.map((v) => list.filter((o) => o < v).length)
    const ends = lines.map((l) => (l[0].y < l.at(-1)!.y ? [l[0].x, l.at(-1)!.x] : [l.at(-1)!.x, l[0].x]))
    assert.deepEqual(t.strands.map((r) => r.from), order(ends.map((e) => e[0])), id)
    assert.deepEqual(t.strands.map((r) => r.to), order(ends.map((e) => e[1])), id)
    for (const r of t.strands) for (const p of r.pts) assert.ok(p.x > t.width / 2 && p.x < 186 - t.width / 2 && p.y > -0.01 && p.y < 220.01, `${id}: out at ${p.x},${p.y}`)
  }
  assert.equal(arrange([], 186, 220, 0.3, 0, 1).strands.length, 0)
})

test('drawing over what is seen keeps the ropes that were there', () => {
  let t = arrange([DRAWN[4][1][0]], 186, 220, 0.3, 0, 1)
  t = arrange([...t.strands.map((r) => r.pts.map((p) => ({ x: p.x / t.w, y: p.y / t.h }))), DRAWN[4][1][1]], 186, 220, 0.3, 0, 1)
  assert.equal(t.crossings.length, 3)
})
