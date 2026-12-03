# tilefit

[![test](https://github.com/PhaedrusWang/tilefit/actions/workflows/test.yml/badge.svg)](https://github.com/PhaedrusWang/tilefit/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Zero-gap weighted tiling.** Give it a list of weights and a box; get back rectangles that fill the box exactly — no holes, flush bottom, no overlaps — with aspect ratios kept in bounds, reading order roughly preserved, and no visible rows or columns.

[English](README.md) · [简体中文](README.zh-CN.md) · [Live demo](https://phaedruswang.github.io/tilefit/demo/)

> **In one line:** think brickwork, not a chessboard — the rows are offset on purpose, and the wall still fills exactly.

![demo](docs/demo.gif)

> The animation above only moves one control: **target uniformity 60% → 100%**.
> The reading in the top-right goes from **61% to 94%**, while **inversions drop from 16 to 0**.
> More regular means closer to a plain grid — and the price is that cards must stay in order.
> Push it the other way and the seams stagger.
>
> The weights are taken from a real board (18 projects, 63 documents down to 1); project names are aliases.

## Why this exists

Every existing layout style fails at one of these:

| Approach | What breaks |
|---|---|
| CSS grid / equal rows | Every row is the same height — looks dead |
| Masonry | Ragged bottom, doesn't fill |
| Treemap (guillotine, strict order) | To keep reading order you must cut horizontally first → full-width bands → still a grid |

`tilefit` keeps the fill and drops the grid. The trick: **let go of "order must be 100% correct"**. A small, bounded amount of card swapping buys staggered seams.

## Install

```bash
npm install tilefit
```

Zero dependencies. Pure ESM. No DOM. You can also just copy `src/`.

## Use

```js
import { layout } from 'tilefit';

const { boxes, stats } = layout(
  [{ id: 'a', weight: 40 }, { id: 'b', weight: 12 }, { id: 'c', weight: 3 }],
  { width: 1280, height: 800 },
);

// boxes → [{ id:'a', x:0, y:0, w:900, h:800 }, ...]
for (const b of boxes) {
  el.style.cssText =
    `position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
}
```

## Data contract

**Two things per item: a weight and a position in the order.** Nothing else.
No titles, no timestamps, no tags — those belong to your renderer, not the tiling.

### Minimum input

```js
items = [
  { id: 'a', weight: 63 },   // weight: relative area. Any positive number.
  { id: 'b', weight: 22 },
  { id: 'c', weight: 9 },
]
```

`weight` defaults to `1`. It doesn't have to be a document count — comments, priority,
anything that represents "how much room this deserves".

Order defaults to array order. To set it explicitly:

```js
layout(items, { width, height, order: ['c', 'a', 'b'] })  // ids or indices both work
```

### Options

| Option | Default | Meaning |
|---|---|---|
| `width` / `height` | required | Container size (any unit, px recommended) |
| `maxRatio` | `2.2` | Max aspect ratio per card. **Hard constraint** — retried until zero violations |
| `tolerance` | `0.10` | Max fraction of card pairs allowed to swap order. Higher → more staggered; `0` → almost strictly ordered |
| `fidelity` | `0.06` | Max area displacement for a single card, as a fraction of the canvas |
| `targetUniformity` | `null` | Desired uniformity (0–1). When set, picks the candidate closest to it; otherwise minimises it |
| `order` | `null` | Desired order — indices `[2,0,1]` or ids `['c','a','b']` |
| `seed` | `1` | RNG seed. Same input → same output |
| `restarts` | `800` | Random restarts. More = better looking (18 cards ≈ 10–30 ms) |
| `branch` | `4` | Randomly pick among the N lowest-error cuts per level |
| `pick` | `0` | Take the n-th best solution (0 = best). Used for "shuffle to another layout" |
| `comfort` | `[0.58, 1.86]` | Comfortable aspect band. **Statistics only**, not optimised |

### Result

```js
{
  boxes: [{ id, x, y, w, h }],      // exact tiling, no gaps, no overlaps
  stats: {
    over,          // cards outside maxRatio — should be 0
    bad,           // inside maxRatio but outside the comfort band
    inversions,    // number of swapped card pairs
    tolerance,     // inversions / total pairs
    uniformity,    // 1 = even rows, lower = staggered
    throughLines,  // seams that run edge to edge (fewer = less grid-like)
    areaError,     // largest single-card area displacement, fraction of canvas
    pick, total,   // which candidate was taken / how many were available
    satisfied,     // all ratios within maxRatio
    toleranceMet,  // inversions within the requested tolerance
  },
}
```

## Tuning uniformity

`uniformity` is **not a free knob**. Its floor is decided by geometry — canvas aspect,
`maxRatio`, weight spread, card count. `targetUniformity` lets you ask for a value; you
get the closest reachable one.

Measured on one canvas (1414×1304, real weights):

| `targetUniformity` | Achieved | Inversions |
|---|---|---|
| 60% | **61%** | 16 |
| 70% | 72% | 0 |
| 80% | 78% | 0 |
| 90% | 89% | 0 |
| 100% | **94%** | 0 |

Below ~61% nothing is reachable on that canvas. To go lower you need a wider canvas,
a looser `maxRatio`, or a bigger `fidelity` budget.

A visual demo lives in [demo/index.html](demo/index.html) (`npx serve .`).

## When it can't

The library reports rather than pretends:

| Situation | Symptom | Fix |
|---|---|---|
| Canvas aspect is extreme (e.g. 1600×400) | `stats.over > 0` | Change the container aspect, or use `masonry()` |
| Weight ratio > ~30× | some areas drift | compress weights (e.g. `log`) first |
| More than ~100 cards | slow | lower `restarts`, or use `masonry()` |

## Masonry fallback

```js
import { masonry } from 'tilefit';
const { boxes, height } = masonry(items, { width: 1200, columnWidth: 300 });
```

Doesn't fill and the bottom is ragged, but it scrolls forever — good for many cards
or very narrow viewports.

## How it works

Guillotine cutting + random orientation + multi-objective selection.

1. Normalise weights to areas so that `Σarea = canvas area` (this is what guarantees zero gaps).
2. Recursively cut: enumerate every `(cut position, orientation)`, order by area error,
   randomly pick among the best few.
3. Each card has a minimum side `√(area / maxRatio)`; the cut stays inside the feasible
   interval, so no card can ever violate the ratio.
4. Run `restarts` times with a fixed seed, then filter: ratio → order → area fidelity,
   and rank by uniformity → through-lines → inversions.

Why randomness: with strictly correct order, the only valid cut order is horizontal-first,
which produces full-width bands — exactly what we're trying to avoid.
See [docs/algorithm.md](docs/algorithm.md) for the full derivation.

## Development

```bash
npm test        # 225 invariant tests
npx serve .     # open demo/index.html
```

Source comments are in Chinese; the docs are bilingual.

## License

MIT
