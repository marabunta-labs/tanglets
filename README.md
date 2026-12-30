# Tanglets

**Make printable follow-the-rope puzzles: who gets what?** For children's books, puzzle books or a rainy afternoon.

## Features

- Ropes, hoses, pipes, snakes, cables and ribbons that pass over and under each other, with corkscrews.
- From 2 to 10 at once, with the tangle, corkscrews, thickness and tightness you choose.
- Or draw them yourself, up to 10: each stroke becomes a rope, set among the others with the crossings you drew.
- On the whole page or filling a shape: a heart, a star, a cat, a dinosaur… or a drawing of your own, uploaded or painted there.
- Three challenges: each one has its pair, only one gets the prize, or numbers and letters with gaps for the answers.
- Emojis, names or your own pictures at both ends.
- All the same colour (hard), each its own (easy), or in white to colour in.
- PDF and SVG that print sharp at any size, and PNG at 300 dpi, with the solution apart. A4, A5, Letter and 8.5 × 8.5 in, portrait or landscape.
- English, Español, Français, Deutsch and Português.

No backend and no accounts: pictures never leave the browser.

![Tanglets](public/og-image.png)

## How it works

1. The faces of a grid are painted in two colours and the ropes run along the borders between them, so at every point two ropes either cross or stay apart. A maximum flow finds as many separate ways from top to bottom as ropes, and random swaps make them alike in length and well mixed ([`src/lib/plan.ts`](src/lib/plan.ts)).
2. The ropes are left to settle like real ones until the grid is gone, corkscrews are added on free stretches, and each crossing gets one rope over the other ([`src/lib/tangle.ts`](src/lib/tangle.ts)). The tighter, the closer they may be, and the more the nearest rope reaches into every empty space.
3. Every puzzle is checked for places where the eye could take the wrong rope, and changed when there is any (`doubts` and `clearPlan` in the same file).
4. Ropes drawn by hand skip the grid: their ends are spread out evenly, their crossings are found and kept, and they settle in the same way ([`src/lib/drawn.ts`](src/lib/drawn.ts)).
5. To fill a shape, the grid only has the faces inside it, ropes run along its edge, and they settle against the real outline. The ends go around it, as far apart as they can ([`src/lib/room.ts`](src/lib/room.ts), and [`src/lib/mask.ts`](src/lib/mask.ts) to find the silhouette in a picture).
6. Ropes are drawn once, and again for a short stretch wherever they go over ([`src/lib/draw.ts`](src/lib/draw.ts)).
7. The sheet is a list of lines, shapes, pictures and texts in millimetres, from which SVG, PNG and PDF are made ([`src/lib/sheet.ts`](src/lib/sheet.ts), [`src/lib/export.ts`](src/lib/export.ts)).

## Development

```bash
npm install
npm run dev
npm test
npm run build
```

## License

[MIT](LICENSE)
