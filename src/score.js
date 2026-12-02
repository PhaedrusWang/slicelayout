// 四个指标。全部是纯函数，输入 boxes（id → [x,y,w,h]）和画布尺寸。

/** 按阅读顺序（先 y 后 x）排序后的 id 序列 */
export function readingOrder(boxes) {
  return Object.keys(boxes)
    .map(Number)
    .sort((a, b) => (boxes[a][1] - boxes[b][1]) || (boxes[a][0] - boxes[b][0]));
}

/** 逆序对数：实际阅读顺序与期望顺序之间的「换位数」 */
export function inversions(boxes, order) {
  const seq = readingOrder(boxes);
  const rank = new Map();
  order.forEach((id, i) => rank.set(id, i));
  let inv = 0;
  for (let p = 0; p < seq.length; p++)
    for (let q = p + 1; q < seq.length; q++)
      if (rank.get(seq[p]) > rank.get(seq[q])) inv++;
  return inv;
}

/** 比例越界数（超出硬上限）与不理想数（在硬上限内但不在舒适区间） */
export function ratioStats(boxes, maxRatio, comfort) {
  let over = 0, bad = 0;
  const hi = maxRatio * (1 + 1e-6);      // 容忍浮点误差，避免「刚好等于上限」被误判
  for (const id in boxes) {
    const r = boxes[id][2] / boxes[id][3];
    if (r > hi || r < 1 / hi) over++;
    else if (comfort && (r < comfort[0] || r > comfort[1])) bad++;
  }
  return { over, bad };
}

/** 贯穿线：一条横缝/竖缝拉满整个画布的数量。横带布局 4~5，错开布局 3~4。 */
export function throughLines(boxes, W, H) {
  const byY = new Map(), byX = new Map();
  for (const id in boxes) {
    const b = boxes[id];
    const y = Math.round(b[1]), x = Math.round(b[0]);
    byY.set(y, (byY.get(y) || 0) + b[2]);
    byX.set(x, (byX.get(x) || 0) + b[3]);
  }
  let n = 0;
  for (const v of byY.values()) if (v >= 0.95 * W) n++;
  for (const v of byX.values()) if (v >= 0.95 * H) n++;
  return n;
}

/** 行内等高比例：同一排里高度与多数一致的卡占比。横带布局恒为 1，错开布局 ~0.72。 */
export function rowUniformity(boxes) {
  const byY = new Map();
  for (const id in boxes) {
    const y = Math.round(boxes[id][1]);
    if (!byY.has(y)) byY.set(y, []);
    byY.get(y).push(Math.round(boxes[id][3]));
  }
  let unif = 0, tot = 0;
  for (const hs of byY.values()) {
    const cnt = new Map();
    for (const h of hs) cnt.set(h, (cnt.get(h) || 0) + 1);
    unif += Math.max(...cnt.values());
    tot += hs.length;
  }
  return tot ? unif / tot : 1;
}
