// 随机化 guillotine 生成器。
//
// 为什么需要随机：强制「顺序完全正确」时切分只能先横后竖，结果是一条条全宽横带
// （带内等高）。要打破它，只能让方向也参与随机，代价是少量卡片换位。
//
// 关键改动（v2）：切点不再钉死在面积比例上，而是**先在可行区间内移动**。
//   每张卡有最小边长 minSide = sqrt(area / maxRatio) —— 只要它两个方向都不小于这个值，
//   它的宽高比就一定落在 [1/maxRatio, maxRatio] 内。
//   所以一刀切下去的可行区间是：
//       f ∈ [ minSide_L / 宽 , 1 - minSide_R / 宽 ]
//   取「离面积理想值最近」的那个点。区间为空说明这一刀不可行，换切点/换方向。
//   这样递归到底，每张卡都必然满足比例约束，不需要事后修补。


// 一颗「叶子」卡占满矩形时，宽高比必须落在 [1/M, M]；
// 内部节点只需要两个方向都不小于成员里最大的 minSide。
function vRange(L, R, w, h, mL, mR, M_) {
  let lo = L.length === 1 ? h / w / M_ : mL / w;
  let hi = 1 - (R.length === 1 ? h / w / M_ : mR / w);
  if (L.length === 1) hi = Math.min(hi, (M_ * h) / w);
  if (R.length === 1) lo = Math.max(lo, 1 - (M_ * h) / w);
  return [Math.max(0, lo), Math.min(1, hi)];
}
function hRange(L, R, w, h, mL, mR, M_) {
  let lo = L.length === 1 ? w / h / M_ : mL / h;
  let hi = 1 - (R.length === 1 ? w / h / M_ : mR / h);
  if (L.length === 1) hi = Math.min(hi, (M_ * w) / h);
  if (R.length === 1) lo = Math.max(lo, 1 - (M_ * w) / h);
  return [Math.max(0, lo), Math.min(1, hi)];
}

const SAFE = 0.998;   // 内部留 0.2% 安全边距，避免浮点把「刚好等于上限」判成越界
// 切点最多偏离面积理想值多少。
// 只有「这一刀的孩子里有叶子卡」时才允许大改（叶子的宽高比不能靠后续切割再修），
// 两边都还要继续切时几乎不许动 —— 否则误差会逐层放大，最后某张卡面积能差一倍。
const DEV_LEAF = 0.25;
const DEV_INNER = 0.02;

export function buildFree(W, H, A, order, rnd, M, maxRatio) {
  const out = {};
  let dirty = false;   // 是否用过兜底硬切（用了就一定破比例，调用方应丢弃重试）
  const M_ = maxRatio * SAFE;

  function rec(idxs, x, y, w, h) {
    if (idxs.length === 1) { out[idxs[0]] = [x, y, w, h]; return; }

    let S = 0;
    for (const i of idxs) S += A[i];

    // ★ 关键：这一块矩形自己的面积可能已经不等于成员面积之和了（上一刀被夹紧过）。
    //   所以最小边长要按「本块的实际面积」重算，而不是沿用全局值 —— 否则误差逐层累积，
    //   最后就切出装不下的死胡同。
    const k = (w * h) / S;
    const side = (i) => Math.sqrt(A[i] * k / M_);

    const opts = [];
    for (let cut = 1; cut < idxs.length; cut++) {
      const L = idxs.slice(0, cut), R = idxs.slice(cut);
      let SL = 0, mL = 0;
      for (const i of L) { SL += A[i]; const s = side(i); if (s > mL) mL = s; }
      let SR = S - SL, mR = 0;
      for (const i of R) { const s = side(i); if (s > mR) mR = s; }

      // 竖切：宽度 frac 给左，h 两边共用
      {
        const [lo, hi] = vRange(L, R, w, h, mL, mR, M_);
        if (lo <= hi && !(L.length > 1 && h < mL) && !(R.length > 1 && h < mR)) {
          const ideal = SL / S;
          const f = Math.min(hi, Math.max(lo, ideal));
          const dev = Math.abs(f - ideal);
          if (dev <= (L.length === 1 || R.length === 1 ? DEV_LEAF : DEV_INNER))
            opts.push({ v: 1, L, R, s1: w * f, s2: w * (1 - f),
                        err: Math.abs(w * f * h - SL * k) / (w * h) + dev * 2 });
        }
      }
      // 横切
      {
        const [lo, hi] = hRange(L, R, w, h, mL, mR, M_);
        if (lo <= hi && !(L.length > 1 && w < mL) && !(R.length > 1 && w < mR)) {
          const ideal = SL / S;
          const f = Math.min(hi, Math.max(lo, ideal));
          const dev = Math.abs(f - ideal);
          if (dev <= (L.length === 1 || R.length === 1 ? DEV_LEAF : DEV_INNER))
            opts.push({ v: 0, L, R, s1: h * f, s2: h * (1 - f),
                        err: Math.abs(h * f * w - SL * k) / (w * h) + dev * 2 });
        }
      }
    }

    if (!opts.length) {
      dirty = true;
      // 理论兜底：这一块本身就装不下（只可能是根矩形比例本身就超限）。
      // 按面积最接近的位置硬切，保证函数永远有输出。
      let bb = null;
      for (let k = 1; k < idxs.length; k++) {
        const L = idxs.slice(0, k), R = idxs.slice(k);
        let SL = 0;
        for (const i of L) SL += A[i];
        const wl = (w * SL) / S, ht = (h * SL) / S;
        const ev = Math.abs(wl * h - SL), eh = Math.abs(w * ht - SL);
        if (!bb || ev < bb.e) bb = { v: 1, L, R, s1: wl, s2: w - wl, e: ev };
        if (eh < bb.e) bb = { v: 0, L, R, s1: ht, s2: h - ht, e: eh };
      }
      if (bb.v) { rec(bb.L, x, y, bb.s1, h); rec(bb.R, x + bb.s1, y, bb.s2, h); }
      else { rec(bb.L, x, y, w, bb.s1); rec(bb.R, x, y + bb.s1, w, bb.s2); }
      return;
    }

    opts.sort((p, q) => p.err - q.err);
    const take = opts[Math.floor(rnd() * Math.min(M, opts.length))];
    if (take.v) { rec(take.L, x, y, take.s1, h); rec(take.R, x + take.s1, y, take.s2, h); }
    else { rec(take.L, x, y, w, take.s1); rec(take.R, x, y + take.s1, w, take.s2); }
  }

  rec(order.slice(), 0, 0, W, H);
  return { boxes: out, dirty };
}
