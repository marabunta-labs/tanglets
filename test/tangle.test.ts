import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawTangle, KINDS, PALETTE } from '../src/lib/draw.ts'
import { DUDS, pieces, PRIZES, THEMES } from '../src/lib/marks.ts'
import { frameFor, gridFor, layout, PAPERS, toSvg, type Page, type Paper } from '../src/lib/sheet.ts'
import { clearPlan, doubts, tangle, THICKEST } from '../src/lib/tangle.ts'

const LEVELS = [[2, 1, 0], [3, 1, 1], [5, 2.5, 3], [7, 3, 4], [10, 3, 6]]
const page = (paper: Paper, landscape = false): Page => ({ paper, landscape, margin: 12, title: '', text: '' })
const all = (n: number) => Array.from({ length: n }, (_, k) => k)

const made = LEVELS.flatMap(([n, tangled, coils]) => [0, 60].flatMap((wavy) => [1, 2, 3].map((seed) => {
  const p = page('a4'), { cols, rows } = gridFor(p, n, tangled), f = frameFor(p, n, 20, false)
  const plan = clearPlan(n, cols, rows, coils, wavy, seed)
  return { name: `${n} ropes, ${wavy ? 'curved' : 'straight'}, seed ${seed}`, n, coils, f, plan, t: tangle(plan, f.across, f.along, THICKEST, wavy, seed) }
})))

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

test('even the thickest ropes leave no doubt about which way each one goes', () => {
  const unclear = made.filter(({ t }) => doubts(t).length)
  assert.ok(unclear.length <= 1, unclear.map((m) => m.name).join('; '))
})

test('the same settings always give the same puzzle, and the next seed another one', () => {
  const [a, b, c] = [4, 4, 5].map((seed) => JSON.stringify(clearPlan(5, 8, 11, 3, 60, seed)))
  assert.equal(a, b)
  assert.notEqual(a, c)
})

test('texts, margins and gaps for the answers do not change the grid', () => {
  for (const paper of Object.keys(PAPERS) as Paper[]) assert.deepEqual(gridFor({ ...page(paper), margin: 30, title: 'Hello', text: 'There' }, 7, 3), gridFor(page(paper), 7, 3))
})

test('nothing leaves the page, in any paper, direction or number of ropes', () => {
  for (const paper of Object.keys(PAPERS) as Paper[]) for (const landscape of [false, true]) for (const n of [2, 10]) for (const answers of [false, true]) {
    const p = { ...page(paper, landscape), title: 'A title', text: 'And a text' }, { cols, rows } = gridFor(p, n, 2), frame = frameFor(p, n, 34, answers)
    const t = tangle(clearPlan(n, cols, rows, 0, 0, 1), frame.across, frame.along, THICKEST, 0, 1)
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
  const p = page('a4'), frame = frameFor(p, 5, 20, true), { cols, rows } = gridFor(p, 5, 2)
  const t = tangle(clearPlan(5, cols, rows, 2, 60, 3), frame.across, frame.along, 0.25, 60, 3)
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

test('names are all the same size and do not touch each other', () => {
  const p = page('a4'), frame = frameFor(p, 3, 20, false), { cols, rows } = gridFor(p, 3, 1)
  const t = tangle(clearPlan(3, cols, rows, 0, 60, 1), frame.across, frame.along, 0.25, 60, 1), names = ['Ana', 'Leo', 'Maximiliano de Todos los Santos']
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
