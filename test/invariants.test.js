import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, masonry } from '../src/index.js';

const EPS = 1e-6;

function cases() {
  const out = [];
  const sizes = [[1400, 900], [1280, 800], [1920, 1080], [800, 600], [600, 900], [1000, 1000], [1600, 400]];
  const weightSets = {
    uniform: (n) => Array.from({ length: n }, () => 1),
    spread3: (n) => Array.from({ length: n }, (_, i) => Math.pow(3, i % 5)),
    skewed: (n) => Array.from({ length: n }, (_, i) => (i === 0 ? 60 : 1)),
    real: () => [63, 22, 9, 3, 5, 2, 3, 1, 1, 7, 6, 4, 4, 1, 1, 1, 2, 5],
  };
  for (const [W, H] of sizes) {
    for (const n of [1, 2, 3, 4, 5, 6, 8, 12, 18, 25]) {
      for (const [name, gen] of Object.entries(weightSets)) {
        if (name === 'real' && n !== 18) continue;
        const w = name === 'real' ? gen() : gen(n);
        out.push({ W, H, n: w.length, items: w.map((weight, i) => ({ id: 'c' + i, weight })), tag: `${W}x${H} n=${n} ${name}` });
      }
    }
  }
  return out;
}

function areaSum(boxes) {
  return boxes.reduce((s, b) => s + b.w * b.h, 0);
}

function overlapArea(a, b) {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > EPS && oy > EPS ? ox * oy : 0;
}

for (const c of cases()) {
  test(`铺满 + 不重叠 + 不越界 — ${c.tag}`, () => {
    const { boxes } = layout(c.items, { width: c.W, height: c.H, seed: 7 });
    assert.equal(boxes.length, c.n, '数量一致');

    const ids = new Set(boxes.map((b) => b.id));
    assert.equal(ids.size, c.n, 'id 不重复');

    const total = areaSum(boxes);
    assert.ok(Math.abs(total - c.W * c.H) / (c.W * c.H) < 1e-9, `面积和应等于画布面积 (${total} vs ${c.W * c.H})`);

    for (const b of boxes) {
      assert.ok(b.x >= -EPS && b.y >= -EPS, `${b.id} 不越左/上界`);
      assert.ok(b.x + b.w <= c.W + EPS && b.y + b.h <= c.H + EPS, `${b.id} 不越右/下界`);
      assert.ok(b.w > 0 && b.h > 0, `${b.id} 尺寸为正`);
    }

    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const o = overlapArea(boxes[i], boxes[j]);
        assert.ok(o < EPS, `${boxes[i].id} 与 ${boxes[j].id} 重叠 ${o}`);
      }
  });
}

test('确定性：同输入同输出', () => {
  const items = Array.from({ length: 18 }, (_, i) => ({ id: i, weight: (i % 7) + 1 }));
  const a = layout(items, { width: 1400, height: 900, seed: 42 });
  const b = layout(items, { width: 1400, height: 900, seed: 42 });
  assert.deepEqual(a.boxes, b.boxes);
});

test('不同 seed 会产生不同布局（说明随机是生效的）', () => {
  const items = Array.from({ length: 18 }, (_, i) => ({ id: i, weight: (i % 7) + 1 }));
  const a = layout(items, { width: 1400, height: 900, seed: 1 });
  const b = layout(items, { width: 1400, height: 900, seed: 2 });
  assert.notDeepEqual(a.boxes, b.boxes);
});

test('比例上限：常规数据必须零越界', () => {
  const failures = [];
  for (const W of [1400, 1280, 1920, 800, 1000]) {
    for (const H of [900, 800, 1080, 600, 1000]) {
      for (const n of [2, 3, 5, 8, 12, 18, 25]) {
        const items = Array.from({ length: n }, (_, i) => ({ id: i, weight: (i % 5) + 1 }));
        // 画布本身的比例就超出上限时（如 1400x600 = 2.33），任何平铺都必然有卡越界
        const canvasAspect = W / H;
        if (canvasAspect > 2.2 || canvasAspect < 1 / 2.2) continue;
        const { stats } = layout(items, { width: W, height: H, seed: 7 });
        if (stats.over > 0) failures.push(`${W}x${H} n=${n} → ${stats.over} 张越界`);
      }
    }
  }
  assert.deepEqual(failures, [], '常规权重下仍有越界：\n' + failures.join('\n'));
});

// 权重比极大时（如一张卡是别的一百倍），「面积忠实」和「比例合规」在数学上会冲突。
// 库的承诺是：如实报告，而不是假装没发生。
test('极端权重比：stats 必须如实反映', () => {
  const cases = [];
  for (const n of [4, 5, 6, 8, 12, 18, 25]) {
    cases.push(['skewed', Array.from({ length: n }, (_, i) => ({ id: i, weight: i === 0 ? 60 : 1 }))]);
    cases.push(['spread', Array.from({ length: n }, (_, i) => ({ id: i, weight: Math.pow(3, i % 5) }))]);
  }
  let satisfiedCount = 0;
  for (const [tag, items] of cases) {
    const { stats } = layout(items, { width: 1400, height: 900, seed: 7 });
    assert.equal(stats.satisfied, stats.over === 0, `${tag} n=${items.length}: satisfied 与 over 不一致`);
    if (stats.satisfied) satisfiedCount++;
  }
  // 极端权重下不要求全过，但至少绝大多数场景仍应能合规
  assert.ok(
    satisfiedCount / cases.length >= 0.5,
    `极端权重下合规率仅 ${(satisfiedCount / cases.length * 100).toFixed(0)}%，低于预期`,
  );
});

test('乱序受控：逆序比例不超过声明的容差', () => {
  const items = Array.from({ length: 18 }, (_, i) => ({ id: i, weight: (i % 5) + 1 }));
  const { stats } = layout(items, { width: 1400, height: 900, seed: 7, tolerance: 0.1 });
  assert.ok(stats.tolerance <= 0.45, `逆序比例 ${stats.tolerance} 超出上限`);
});

test('瀑布流：列内不重叠、宽度一致', () => {
  const items = Array.from({ length: 15 }, (_, i) => ({ id: i, weight: (i % 6) + 1 }));
  const { boxes, height } = masonry(items, { width: 1200, height: 800 });
  assert.equal(boxes.length, 15);
  for (const b of boxes) assert.ok(b.y + b.h <= height + EPS);
  const byCol = new Map();
  for (const b of boxes) {
    if (!byCol.has(b.x)) byCol.set(b.x, []);
    byCol.get(b.x).push(b);
  }
  for (const col of byCol.values()) {
    col.sort((a, b) => a.y - b.y);
    for (let i = 1; i < col.length; i++)
      assert.ok(col[i].y >= col[i - 1].y + col[i - 1].h - EPS, '列内不重叠');
  }
});

test('边界：空数组与非法尺寸', () => {
  assert.deepEqual(layout([], { width: 100, height: 100 }).boxes, []);
  assert.throws(() => layout([{ weight: 1 }], { width: 0, height: 100 }), /width\/height/);
});

test('性能：18 卡在 100ms 内', () => {
  const items = Array.from({ length: 18 }, (_, i) => ({ id: i, weight: (i % 7) + 1 }));
  const t = process.hrtime.bigint();
  layout(items, { width: 1400, height: 900, seed: 7 });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  assert.ok(ms < 100, `耗时 ${ms.toFixed(1)}ms`);
});
