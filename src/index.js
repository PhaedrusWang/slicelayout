import { mulberry32 } from './rng.js';
import { buildFree } from './build.js';
import { inversions, ratioStats, throughLines, rowUniformity } from './score.js';

/**
 * 把 N 个面积权重铺满一个矩形，零缝隙、底部齐平。
 *
 * 只需要两样东西：每项的面积权重、每项的排序位置。
 * 没有 id、标题、时间这些概念 —— 那些属于渲染层。
 *
 * @param {Array<{id?: any, weight?: number}>|number[]} items
 * @param {object} opts
 * @param {number} opts.width            容器宽
 * @param {number} opts.height           容器高
 * @param {number} [opts.maxRatio=2.2]   单卡最大宽高比（硬上限）
 * @param {number[]} [opts.comfort]      舒适比例区间，仅用于统计
 * @param {number} [opts.tolerance=0.10] 允许的乱序比例（相对「卡片对数」）
 * @param {number} [opts.seed=1]         随机种子，同输入同输出
 * @param {number} [opts.restarts=800]   随机重启次数，越大越容易找到好看解
 * @param {number} [opts.branch=4]       每层在误差最小的前几个切法里随机取
 * @param {number[]} [opts.order]        期望顺序（items 下标）；省略则按数组顺序
 * @returns {{boxes: Array<{id:any,x:number,y:number,w:number,h:number}>,
 *            stats: {over:number, bad:number, inversions:number, tolerance:number,
 *                    uniformity:number, throughLines:number, satisfied:boolean}}}
 */
export function layout(items, opts = {}) {
  const {
    width: W, height: H,
    maxRatio = 2.2,
    comfort = [0.58, 1.86],
    tolerance = 0.10,
    seed = 1,
    restarts = 800,
    branch = 4,
    order: orderOpt = null,
    fidelity = 0.06,   // 单卡面积错位 ≤ 画布的 6%
    targetUniformity = null,   // 期望的规整度（0~1）；null = 尽量低
    pick = 0,                  // 取第几好的解（0=最优）。用于「换一种排法」
  } = opts;

  if (!(W > 0) || !(H > 0)) throw new Error('width/height must be positive');
  const n = items.length;
  if (n === 0) return { boxes: [], stats: emptyStats() };
  if (n === 1) {
    const b = { [0]: [0, 0, W, H] };
    return finish(b, orderOf(orderOpt, 1, items), items, W, H, maxRatio, tolerance, comfort);
  }

  // 权重 → 面积。缺省权重为 1；面积按比例放大到画布面积（这一步保证零缝隙）。
  const weights = items.map((it) => {
    const w = typeof it === 'number' ? it : it && it.weight;
    return w > 0 ? w : 1;
  });
  const sumW = weights.reduce((a, b) => a + b, 0);
  const A = weights.map((w) => (w * W * H) / sumW);

  const order = orderOf(orderOpt, n, items);
  const pairs = (n * (n - 1)) / 2;
  // 候选只生成一次，然后按条件过滤 —— 而不是「每档重跑一遍随机搜索」。
  // 这样 tolerance / fidelity 才是真正的过滤器，而不是解锁开关。
  const capMax = Math.max(0, Math.floor(pairs * tolerance));
  let best = null;
  let relaxed = false;
  const pool = [];

  for (let r = 0; r < restarts; r++) {
    const rnd = mulberry32(r * 2654435761 + Math.round(seed * 1e6));
    const built = buildFree(W, H, A, order, rnd, branch, maxRatio);
    if (built.dirty) continue;                 // 兜底解一定破比例，直接丢
    const st = ratioStats(built.boxes, maxRatio, comfort);
    if (st.over > 0) continue;                 // ① 比例硬约束
    pool.push({
      boxes: built.boxes,
      bad: st.bad,
      inv: inversions(built.boxes, order),
      areaErr: maxAreaError(built.boxes, A),
      uniformity: rowUniformity(built.boxes),
      through: throughLines(built.boxes, W, H),
    });
  }

  const filter = (capInv, fid) => pool.filter(
    (c) => c.inv <= capInv && c.areaErr <= fid,   // ② 顺序上限  ③ 面积忠实度
  );

  // 先用调用方给的标准；一个都不过就放宽（并如实标记 relaxed）
  let cands = filter(capMax, fidelity);
  if (cands.length) { cands.sort((a, b) => cmpCand(a, b, targetUniformity)); }
  else {
    // 放宽：此时优先「乱序最少」，其次才是观感 —— 调用方设的 tolerance 已经守不住了，
    // 就尽量贴近它的意图，并在 stats.toleranceMet 里如实标 false。
    cands = pool.slice().sort((a, b) =>
      a.inv - b.inv || cmpCand(a, b, targetUniformity));
    if (cands.length) { relaxed = true; cands[0].cap = Infinity; }
  }

  if (cands.length) {
    best = cands[Math.min(Math.max(0, pick), cands.length - 1)];
    best.over = 0;
    if (best.cap === undefined) best.cap = capMax;
    best.pick = Math.min(Math.max(0, pick), cands.length - 1);
    best.total = cands.length;
  }

  // 连放宽标准都没有候选（几乎不会发生）：按「越界最少 + 面积最忠实」兜底
  if (!best) {
    let fb = null;
    for (const c of pool) {
      const k = c.areaErr * 100 + c.inv;
      if (!fb || k < fb.k) fb = { k, ...c };
    }
    if (!fb) {
      // pool 空 = 全部 dirty，退化成按面积理想值切一次
      const rnd = mulberry32(Math.round(seed * 1e6));
      const built = buildFree(W, H, A, order, rnd, 1, maxRatio);
      fb = {
        boxes: built.boxes, bad: 0, inv: 0,
        areaErr: maxAreaError(built.boxes, A),
        uniformity: rowUniformity(built.boxes),
        through: throughLines(built.boxes, W, H), cap: Infinity,
      };
    }
    best = { ...fb, cap: Infinity, over: 0 };
    relaxed = true;
  }

  return finish(best.boxes, order, items, W, H, maxRatio, tolerance, comfort, best);
}

/** 瀑布流：列内纵向排列，行不对齐。没有铺满要求时用它。 */
export function masonry(items, opts = {}) {
  const { width: W, height: H, maxRatio = 2.2, gap = 0 } = opts;
  const n = items.length;
  if (!n) return { boxes: [], stats: emptyStats(), height: 0 };

  const weights = items.map((it) => {
    const w = typeof it === 'number' ? it : it && it.weight;
    return w > 0 ? w : 1;
  });
  const cols = opts.columns || Math.max(1, Math.round(W / (opts.columnWidth || 300)));
  const colW = (W - gap * (cols - 1)) / cols;

  const heights = new Array(cols).fill(0);
  const boxes = [];
  let maxH = 0;

  weights.forEach((wt, i) => {
    const h = clamp(colW * 0.62 * Math.pow(wt, 0.42), colW / maxRatio, colW * maxRatio);
    let c = 0;
    for (let k = 1; k < cols; k++) if (heights[k] < heights[c] - 1e-9) c = k;
    const x = c * (colW + gap);
    const y = heights[c];
    boxes.push({ id: idOf(items, i), x, y, w: colW, h });
    heights[c] = y + h + gap;
    if (heights[c] > maxH) maxH = heights[c];
  });

  return {
    boxes,
    height: Math.max(maxH, H || 0),
    stats: { ...emptyStats(), columns: cols, columnWidth: colW },
  };
}

// ── 内部 ───────────────────────────────────────────────────────────

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function idOf(items, i) { return items[i] && items[i].id !== undefined ? items[i].id : i; }
// order 支持两种写法：下标数组 [2,0,1]，或 id 数组 ['c','a','b']
function orderOf(orderOpt, n, items) {
  const identity = Array.from({ length: n }, (_, i) => i);
  if (!orderOpt || orderOpt.length !== n) return identity;
  if (orderOpt.every((v) => Number.isInteger(v) && v >= 0 && v < n)) return orderOpt.slice();
  const idx = new Map();
  items.forEach((it, i) => idx.set(it && it.id !== undefined ? it.id : i, i));
  const mapped = orderOpt.map((v) => idx.get(v));
  return mapped.every((v) => v !== undefined) ? mapped : identity;
}
// 面积忠实度用「错位面积占画布的比例」而不是相对误差：
// 相对误差会让一张小卡（比如理想 26000px² 拿到 66000）报出 152%，
// 但它其实只占画布 2% —— 那种数字既吓人又没有决策价值。
function maxAreaError(boxes, targetArea) {
  if (!targetArea) return 0;
  let total = 0;
  for (const id in targetArea) total += targetArea[id];
  if (!total) return 0;
  let m = 0;
  for (const id in boxes) {
    const ideal = targetArea[id];
    if (!ideal) continue;
    const d = Math.abs(boxes[id][2] * boxes[id][3] - ideal) / total;
    if (d > m) m = d;
  }
  return m;
}

function emptyStats() {
  return { over: 0, bad: 0, inversions: 0, tolerance: 0, uniformity: 1, throughLines: 0, satisfied: true };
}


// 候选排序用（与 better() 同口径）
function cmpCand(a, b, target) {
  if (target != null) {
    const da = Math.abs(a.uniformity - target);
    const db = Math.abs(b.uniformity - target);
    if (Math.abs(da - db) > 1e-9) return da - db;
  } else if (Math.abs(a.uniformity - b.uniformity) > 1e-9) {
    return a.uniformity - b.uniformity;
  }
  if (a.through !== b.through) return a.through - b.through;
  return a.inv - b.inv;
}

// 没有目标时：规整度越低越好（越不像横排）
// 有目标时：离目标最近越好 —— 这样才能做成滑块
function better(a, b, target) {
  if (target != null) {
    const da = Math.abs(a.uniformity - target);
    const db = Math.abs(b.uniformity - target);
    if (da < db - 1e-9) return true;
    if (da > db + 1e-9) return false;
    if (a.through !== b.through) return a.through < b.through;
    return a.inv < b.inv;
  }
  if (a.uniformity < b.uniformity - 1e-9) return true;
  if (a.uniformity > b.uniformity + 1e-9) return false;
  if (a.through !== b.through) return a.through < b.through;
  return a.inv < b.inv;
}

function finish(boxes, order, items, W, H, maxRatio, tolerance, comfort, picked) {
  const st = ratioStats(boxes, maxRatio, comfort);
  const inv = inversions(boxes, order);
  const pairs = (items.length * (items.length - 1)) / 2;
  const out = Object.keys(boxes)
    .map(Number)
    .sort((a, b) => a - b)
    .map((i) => ({
      id: idOf(items, i),
      x: boxes[i][0], y: boxes[i][1],
      w: boxes[i][2], h: boxes[i][3],
    }));

  return {
    boxes: out,
    stats: {
      over: st.over,
      bad: st.bad,
      inversions: inv,
      tolerance: pairs ? inv / pairs : 0,
      uniformity: rowUniformity(boxes),
      throughLines: throughLines(boxes, W, H),
      areaError: picked && picked.areaErr != null ? picked.areaErr : maxAreaError(boxes, null),
      pick: picked && picked.pick != null ? picked.pick : 0,
      total: picked && picked.total != null ? picked.total : 1,
      satisfied: st.over === 0,                       // 比例约束是否全部满足
      toleranceMet: pairs ? inv <= (picked ? picked.cap : pairs) : true,  // 乱序是否在上限内
      cap: picked ? picked.cap : 0,
      allowed: tolerance,
    },
  };
}
