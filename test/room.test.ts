import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guessGap, prune, silhouette, type Mask } from '../src/lib/mask.ts'
import { rim } from '../src/lib/plan.ts'
import { fill } from '../src/lib/room.ts'
import { facesFor, frameFor, layout, type Page } from '../src/lib/sheet.ts'
import { doubts, tangle } from '../src/lib/tangle.ts'

const SIZE = 400
const paint = (inside: (x: number, y: number) => boolean): Mask => ({ w: SIZE, h: SIZE, on: Uint8Array.from({ length: SIZE * SIZE }, (_, i) => +inside(((i % SIZE) - SIZE / 2) / (SIZE / 2), (Math.floor(i / SIZE) - SIZE / 2) / (SIZE / 2))) })
const MASKS = {
  heart: paint((x, y) => { const u = x * 1.25, v = -y * 1.25 + 0.1; return (u * u + v * v - 1) ** 3 - u * u * v ** 3 < 0 }),
  star: paint((x, y) => Math.hypot(x, y) < 0.62 + 0.3 * Math.cos(5 * Math.atan2(x, -y))),
  ell: paint((x, y) => x > -0.8 && x < 0.8 && y > -0.9 && y < 0.9 && (x < -0.2 || y > 0.3)),
}
const page: Page = { paper: 'a4', landscape: false, margin: 12, title: '', text: '' }
const made = Object.entries(MASKS).flatMap(([shape, mask]) => [[2, 1, 0], [5, 2.5, 3], [10, 3, 6]].map(([n, tangled, coils]) => {
  const thick = 0.3, f = fill(mask, facesFor(page, n, tangled, 0.8), { n, coils, thick, tight: 0.8, wavy: 60, seed: 3 })!, frame = frameFor(page, n, 20, false, f.room)
  return { name: `${n} ropes in a ${shape}`, n, room: f.room, frame, t: tangle(f.plan, frame.across, frame.along, thick, 60, 3, f.tight, f.room) }
}))

test('ropes fill a shape without leaving it, each one from its start to an end of its own', () => {
  for (const { name, n, room, frame, t } of made) {
    const k = frame.across / room.w, all = Array.from({ length: n }, (_, i) => i)
    assert.deepEqual(t.strands.map((r) => r.from).sort((a, b) => a - b), all, name)
    assert.deepEqual(t.strands.map((r) => r.to).sort((a, b) => a - b), all, name)
    for (const r of t.strands) r.pts.forEach((p, i) => { if (r.s[i] > 1.5 * k && r.s[i] < r.length - 1.5 * k) assert.ok(room.depth(p.x / k, p.y / k) > -0.15, `${name}: out by ${room.depth(p.x / k, p.y / k)}`) })
    // near everywhere inside there is a rope
    const pts = t.strands.flatMap((r) => r.pts.map((p) => ({ x: p.x / k, y: p.y / k })))
    for (let x = 0; x < room.w; x += 0.5) for (let y = 0; y < room.h; y += 0.5) if (room.depth(x, y) > 0.5) assert.ok(pts.some((p) => Math.hypot(p.x - x, p.y - y) < 1.9), `${name}: empty at ${x}, ${y}`)
  }
})

test('ropes in a shape can be told apart', () => {
  const unclear = made.filter(({ t }) => doubts(t).length)
  assert.ok(unclear.length <= 1, unclear.map((m) => m.name).join('; '))
})

test('what goes at the ends is on the page, out of the shape and apart', () => {
  for (const { name, n, room, frame } of made) {
    const k = frame.across / room.w, { area, mark } = frame, spots = frame.spots!
    assert.equal(spots.length, 2 * n)
    spots.forEach((p, i) => {
      assert.ok(frame.x + p.x - mark / 2 > area.x - 0.01 && frame.x + p.x + mark / 2 < area.x + area.w + 0.01 && frame.y + p.y - mark / 2 > area.y - 0.01 && frame.y + p.y + mark / 2 < area.y + area.h + 0.01, `${name}: ${i} off the page`)
      const near = Math.min(...room.outline.map((q) => Math.hypot(q.x * k - p.x, q.y * k - p.y)))
      assert.ok(near > mark / 2, `${name}: ${i} over the shape`)
      spots.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > mark, `${name}: ${i} touches another`))
    })
    // read from left to right
    for (const side of [spots.slice(0, n), spots.slice(n)]) side.slice(1).forEach((p, i) => assert.ok(p.x >= side[i].x - mark * 0.2, name))
  }
})

test('titles and margins do not change the puzzle in a shape, only where it goes', () => {
  const { room } = made[1], titled = frameFor({ ...page, title: 'Hello', margin: 25 }, 5, 20, false, room), plain = made[1].frame
  assert.ok(titled.across < plain.across)
  assert.ok(Math.abs(titled.across / titled.along - plain.across / plain.along) < 1e-9)
})

test('the background of the shape goes behind everything, if there is any', () => {
  const { t, frame, n } = made[1], names = Array.from({ length: n }, (_, k) => String(k)), design = { kind: 'rope' as const, page, frame, answers: false, colors: names.map(() => '#ffffff'), starts: names, ends: names, prize: null }
  const first = layout({ ...design, tint: '#abcdef' }, t, false).items[0]
  assert.ok(first.t === 'fill' && first.color === '#abcdef')
  assert.ok(!layout({ ...design, tint: null }, t, false).items.some((i) => i.t === 'fill' && i.color === '#abcdef'))
})

test('a shape that is too thin for the ropes says so', () => {
  assert.equal(fill(paint((x) => Math.abs(x) < 0.006), 100, { n: 10, coils: 0, thick: 0.3, tight: 0.5, wavy: 60, seed: 1 }), null)
})

test('the edge of some faces goes around them once', () => {
  const faces = ['.##.', '####', '.#..'], has = (i: number, j: number) => faces[j]?.[i] === '#'
  assert.equal(rim(has, 1, 0).length, 14)
})

test('the silhouette is found in pictures with a background, and in outlines with a small opening', () => {
  const draw = (ink: (x: number, y: number) => boolean) => { const data = new Uint8ClampedArray(200 * 200 * 4).fill(255); for (let i = 0; i < 200 * 200; i++) if (ink(i % 200, Math.floor(i / 200))) data.set([200, 30, 30, 255], i * 4); return { width: 200, height: 200, data } }
  const size = (m: Mask | null) => m?.on.reduce((a, b) => a + b, 0) ?? 0, disc = Math.PI * 70 ** 2
  assert.ok(Math.abs(size(silhouette(draw((x, y) => Math.hypot(x - 100, y - 100) < 70), 40, 0)) / disc - 1) < 0.02)
  const open = draw((x, y) => Math.abs(Math.hypot(x - 100, y - 100) - 67) < 3 && !(x > 160 && Math.abs(y - 100) < 3))
  assert.ok(Math.abs(size(silhouette(open, 40, guessGap(open, 40))) / disc - 1) < 0.05)
  assert.equal(silhouette(draw(() => true), 40, 0), null)
})

test('thin lines such as whiskers are cut short, and the rest stays as it was', () => {
  const body = paint((x, y) => Math.hypot(x, y) < 0.5), hairy = paint((x, y) => Math.hypot(x, y) < 0.5 || (Math.abs(y) < 0.01 && x > 0 && x < 0.95)), size = (m: Mask) => m.on.reduce((a, b) => a + b, 0)
  const cut = prune(hairy, 8, 10)!
  assert.ok(body.on.every((v, i) => !v || cut.on[i]))
  assert.ok(size(cut) < size(body) + 5 * 30)
  assert.equal(prune(paint((_, y) => Math.abs(y) < 0.01), 8, 10), null)
})

test('a big shape for few ropes is filled too, also with the thickest ones', () => {
  for (const seed of [1, 2, 3]) {
    const f = fill(MASKS.ell, 300, { n: 2, coils: 0, thick: 0.42, tight: 1, wavy: 60, seed })!
    assert.equal(f.plan.ways.length, 2)
  }
})
