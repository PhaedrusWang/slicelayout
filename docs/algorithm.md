# How the algorithm works

[English](algorithm.md) · [简体中文](algorithm.zh-CN.md)

## 1. Problem

Given N weights and a rectangular canvas, produce N rectangles that are pairwise
non-overlapping, fill the canvas exactly, keep their aspect ratios within bounds,
roughly preserve reading order, and **don't look like a grid**.

## 2. Why the obvious approaches fail

- **Grid** — every row is the same height → lifeless.
- **Masonry** — rows don't align → ragged bottom, doesn't fill.
- **Guillotine with strict order** — to keep "reading order = sorted order" you must cut
  horizontally first. That produces full-width bands whose cards are all the same height:
  still a grid, just with uneven band heights.

All three were tried. To get fill + uneven heights + no visible grid, you have to
**relax the order constraint** and let the cut orientation be random too.

## 3. The algorithm

### 3.1 Area normalisation

```
A_i = weight_i / Σweight × W × H      ⇒  ΣA_i = W × H
```

This is the algebraic precondition for zero gaps: every cut is proportional to area,
so the recursion tiles the canvas exactly with no post-processing.

### 3.2 Recursive cutting

For one rectangle and a group of members:

```
for each (cut index k, orientation V/H):
    left/top gets the first k members, right/bottom the rest
    f_ideal = SL / S                    // area-proportional split
    f = clamp(f_ideal, feasible range)  // see 3.3
    err = |actual area - ideal area| / total
sort by err, then randomly pick among the best M
```

### 3.3 Guaranteeing the aspect constraint

Each card has a minimum side:

```
minSide_i = √(A_i / maxRatio)
```

If a card ends up with `w ≥ minSide` and `h ≥ minSide`, then `w/h ∈ [1/maxRatio, maxRatio]`
(because `w·h = A`).

So for a vertical cut the feasible fraction range is:

```
f ∈ [ minSide_L / w , 1 - minSide_R / w ]
```

**The subtle part.** `minSide` must be recomputed from **this rectangle's actual area**,
not from the global one. A previous cut may have been clamped, so a child rectangle's area
no longer equals the sum of its members' target areas. Using the global value lets the
error compound level by level until a rectangle genuinely cannot hold its members —
measured at up to 5 out of 18 cards violating the ratio.

The fix: `k = (w·h) / ΣA_members`, `minSide_i = √(A_i · k / maxRatio)`.

### 3.4 Discarding dirty builds

If a rectangle has no feasible cut at all, the builder falls back to a hard split and flags
the result `dirty`. Dirty builds always violate the ratio constraint, so the caller drops
them and retries another random path.

### 3.5 Selection

Four criteria, in priority order:

| Priority | Metric | Target | Purpose |
|---|---|---|---|
| ① hard | `over` | 0 | no card outside `maxRatio` |
| ② hard | `inversions` | ≤ 10% of pairs | order roughly kept |
| ③ hard | `areaError` | ≤ 6% of canvas | sizes still reflect weights |
| ④ soft | `uniformity` | as low as possible | fraction of cards matching their row's modal height |
| ⑤ soft | `throughLines` | as low as possible | seams running edge to edge |

If nothing passes, the caps are relaxed step by step and `stats.toleranceMet` /
`stats.satisfied` report the truth.

### 3.6 Cost

`O(restarts × n²)`. 18 cards with 800 restarts ≈ 10 ms. Cache the result; only recompute
when the data, the options, or the canvas change.

## 4. Measured limits

- **Canvas aspect outside `maxRatio`** (e.g. 1600×400): any tiling forces some cards out
  of bounds. `stats.over > 0` reports it.
- **Weight ratio above ~30×**: ratio compliance and area fidelity conflict. The library
  preserves the ratio and lets `areaError` grow.
- **n ≤ 3**: very few cut choices, so `uniformity` stays high by construction.

## 5. Tunable surface

| Knob | Effect | Cost |
|---|---|---|
| `targetUniformity` | how staggered the result looks | below the geometric floor has no effect |
| `tolerance` | how much order may be sacrificed | inversions rise |
| `fidelity` | how strictly areas follow weights | staggering room shrinks |
| `maxRatio` | how square cards must be | fewer valid layouts |
| `restarts` | quality of the search | linear time |
| `branch` | diversity of candidates | slightly worse average quality |
| `pick` | which candidate to take | — |

## 6. Tests

`test/invariants.test.js` — 225 cases:

1. Σ area = canvas area (relative error < 1e-9)
2. no pairwise overlap
3. inside bounds, positive size
4. every id present exactly once
5. determinism (same seed → same output)
6. different seeds → different layouts
7. zero ratio violations on ordinary weights
8. stats report honestly on extreme weights
9. inversions within tolerance
10. masonry: no column overlap, ordered within columns
11. empty input, invalid dimensions
12. performance < 100 ms

Semantics worth knowing:

- `satisfied` — all aspect ratios within `maxRatio`
- `toleranceMet` — inversions within the requested tolerance
- both may be false on extreme canvases; the library returns the closest solution rather than failing
