/** Finds the silhouette of a drawing: everything the background, coming in from the border, cannot reach. */

export type Mask = { w: number; h: number; on: Uint8Array }

/** Grows a mask by r pixels (square brush). */
function dilate(src: Uint8Array, w: number, h: number, r: number) {
  if (!r) return src
  const pass = (a: Uint8Array, len: number, lines: number, step: number, next: number) => {
    const out = new Uint8Array(a.length)
    for (let l = 0; l < lines; l++) {
      let last = -Infinity
      for (let i = 0; i < len; i++) { const p = l * next + i * step; if (a[p]) last = i; if (i - last <= r) out[p] = 1 }
      last = Infinity
      for (let i = len - 1; i >= 0; i--) { const p = l * next + i * step; if (a[p]) last = i; if (last - i <= r) out[p] = 1 }
    }
    return out
  }
  return pass(pass(src, w, h, 1, w), h, w, w, 1)
}

/** Marks with `id` the pixels connected to `start` through those where `free` holds; returns how many. */
function flood(w: number, h: number, start: number, free: (i: number) => boolean, label: Int32Array, id: number) {
  const stack: number[] = []
  const visit = (i: number) => { if (!label[i] && free(i)) { label[i] = id; stack.push(i) } }
  visit(start)
  let count = 0
  while (stack.length) {
    const i = stack.pop()!, x = i % w
    count++
    if (x > 0) visit(i - 1)
    if (x < w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < w * (h - 1)) visit(i + w)
  }
  return count
}

/**
 * @param tolerance how far from the background colour still counts as background (0-255)
 * @param gap closes openings in the outline up to about twice this many pixels
 * @returns the biggest piece, or null when the drawing cannot be told from the background
 */
export function silhouette(img: { width: number; height: number; data: Uint8ClampedArray }, tolerance: number, gap: number): Mask | null {
  const { width, height, data } = img
  // the most common border colour is the background
  const votes = new Map<number, number>()
  const border = (i: number) => {
    const p = i * 4, key = data[p + 3] < 128 ? -1 : ((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4)
    votes.set(key, (votes.get(key) ?? 0) + 1)
  }
  for (let x = 0; x < width; x++) { border(x); border((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { border(y * width); border(y * width + width - 1) }
  const bg = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
  const back = [(bg >> 8) & 15, (bg >> 4) & 15, bg & 15].map((v) => v * 16 + 8)

  // a margin all around lets the background go past drawings that touch the edge
  const m = gap + 2, w = width + 2 * m, h = height + 2 * m
  const solid = new Uint8Array(w * h)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4
    if (data[p + 3] < 128) continue
    if (bg >= 0 && Math.max(Math.abs(data[p] - back[0]), Math.abs(data[p + 1] - back[1]), Math.abs(data[p + 2] - back[2])) <= tolerance) continue
    solid[(y + m) * w + x + m] = 1
  }
  const thick = dilate(solid, w, h, gap)
  const reached = new Int32Array(w * h)
  flood(w, h, 0, (i) => !thick[i], reached, 1)
  const outside = dilate(Uint8Array.from(reached), w, h, gap)
  const inside = (i: number) => solid[i] === 1 || !outside[i]

  const label = new Int32Array(w * h)
  let best = 0, most = 0
  for (let i = 0, id = 1; i < label.length; i++) if (!label[i] && inside(i)) {
    const count = flood(w, h, i, inside, label, id)
    if (count > most) { most = count; best = id }
    id++
  }
  if (most < width * height * 0.01 || most > width * height * 0.995) return null
  const on = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) on[y * width + x] = label[(y + m) * w + x + m] === best ? 1 : 0
  return { w: width, h: height, on }
}

/** The smallest gap that closes the outline: 0 unless closing it more makes the silhouette much bigger. */
export function guessGap(img: Parameters<typeof silhouette>[0], tolerance: number) {
  const area = (gap: number) => silhouette(img, tolerance, gap)?.on.reduce((a, b) => a + b, 0) ?? 0
  const full = area(24)
  return [0, 4, 8, 16].find((gap) => area(gap) >= full * 0.85) ?? 24
}

/** The shape without its thin lines, such as whiskers, except for the first `keep` pixels of each one: only what is wider than twice `thin` stays whole. */
export function prune({ w, h, on }: Mask, thin: number, keep: number): Mask | null {
  // with an empty margin, for what touches the edge to be thinned from there too
  const W = w + 2, H = h + 2, all = new Uint8Array(W * H)
  for (let y = 0; y < h; y++) all.set(on.subarray(y * w, (y + 1) * w), (y + 1) * W + 1)
  const core = dilate(all.map((v) => 1 - v), W, H, thin).map((v) => 1 - v)
  const biggest = (a: Uint8Array) => {
    const label = new Int32Array(a.length)
    let best = 0, most = 0
    for (let i = 0, id = 1; i < a.length; i++) if (a[i] && !label[i]) { const count = flood(W, H, i, (j) => a[j] === 1, label, id); if (count > most) { most = count; best = id } id++ }
    return most ? Uint8Array.from(label, (v) => +(v === best)) : null
  }
  const wide = biggest(core), near = wide && dilate(wide, W, H, thin + keep), left = near && biggest(all.map((v, i) => v & near[i]))
  return left && { w, h, on: Uint8Array.from(on, (_, i) => left[(Math.floor(i / w) + 1) * W + (i % w) + 1]) }
}
