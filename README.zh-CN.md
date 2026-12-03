# tilefit

[![test](https://github.com/PhaedrusWang/tilefit/actions/workflows/test.yml/badge.svg)](https://github.com/PhaedrusWang/tilefit/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**零缝隙的加权平铺。** 给一组权重和一个矩形，拿回一组恰好铺满它的矩形：不留空、底部齐平、互不重叠，宽高比始终在范围内，阅读顺序大致保持，而且**看不出横竖方向的网格感**。

[English](README.md) · [简体中文](README.zh-CN.md) · [在线 demo](https://phaedruswang.github.io/tilefit/demo/)

> **一句话：** 想象砖墙，而不是棋盘——砖缝故意错开，墙面照样严丝合缝地铺满。

![demo](docs/demo.gif)

> 上面这段动画只动了一个参数：**目标规整度 60% → 100%**。
> 右上角的读数从 **61% 涨到 94%**，同时**逆序从 16 掉到 0**。
> 越规整就越接近横排，代价是卡片必须按顺序排；反过来压低规整度，接缝就错开。
>
> 权重取自一块真实看板（18 个项目，文档数从 63 份到 1 份），项目名已换成化名。

## 为什么做这个

现有的排布方式各缺一块：

| 做法 | 问题 |
|---|---|
| CSS Grid / 等高行 | 每排一样高，显得死板 |
| 瀑布流 masonry | 底部参差，铺不满 |
| Treemap（guillotine + 严格顺序） | 要保持阅读顺序就必须先横切 → 全宽横带 → 还是网格 |

`tilefit` 保住“铺满”，只放弃“网格”。关键一步：**松开“顺序必须 100% 正确”**。
用一小部分、有上限的卡片换位，换来接缝错开。

## 安装

```bash
npm install tilefit
```

零依赖、纯 ESM、不碰 DOM。也可以直接拷 `src/` 目录。

## 用法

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

## 数据契约

**每项只要两样：一个权重、一个排序位置。** 别的都不需要。
标题、时间、标签那些属于渲染层，不属于平铺算法。

### 最小输入

```js
items = [
  { id: 'a', weight: 63 },   // weight：相对面积，任意正数
  { id: 'b', weight: 22 },
  { id: 'c', weight: 9 },
]
```

`weight` 省略时按 `1` 算。它不必是文档数——评论数、优先级、任何“这张卡该占多大”的量都行。

排序默认按数组顺序。要指定：

```js
layout(items, { width, height, order: ['c', 'a', 'b'] })  // 传 id 或下标都行
```

### 参数

| 参数 | 默认 | 含义 |
|---|---|---|
| `width` / `height` | 必填 | 容器尺寸（任意单位，建议 px） |
| `maxRatio` | `2.2` | 单卡最大宽高比。**硬约束**，超出会重试到 0 |
| `tolerance` | `0.10` | 允许换位的卡片对比例。调高更错落；`0` 接近严格按顺序 |
| `fidelity` | `0.06` | 单卡面积错位上限，占画布比例 |
| `targetUniformity` | `null` | 期望规整度（0~1）。设了就挑最接近的；不设就尽量低 |
| `order` | `null` | 期望顺序，下标 `[2,0,1]` 或 id `['c','a','b']` |
| `seed` | `1` | 随机种子，同输入同输出 |
| `restarts` | `800` | 随机重启次数，越多越好看（18 卡约 10~30ms） |
| `branch` | `4` | 每层在误差最小的前几个切法里随机取 |
| `pick` | `0` | 取第几好的解（0=最优），用于“换一种排法” |
| `comfort` | `[0.58, 1.86]` | 舒适比例区间。**仅统计**，不参与优化 |

### 返回值

```js
{
  boxes: [{ id, x, y, w, h }],      // 精确铺满，无缝隙无重叠
  stats: {
    over,          // 超出 maxRatio 的卡数，应为 0
    bad,           // 在 maxRatio 内但不在舒适区间
    inversions,    // 换位的卡片对数
    tolerance,     // inversions / 卡片对数
    uniformity,    // 1 = 每排等高，越低越错落
    throughLines,  // 拉满整个画布的接缝数（越少越不像网格）
    areaError,     // 最大单卡面积错位，占画布比例
    pick, total,   // 取了第几个解 / 一共有多少可选
    satisfied,     // 比例约束是否全部满足
    toleranceMet,  // 乱序是否在 tolerance 之内
  },
}
```

## 规整度能调到多低

`uniformity` **不是一个自由参数**。它的下限由几何决定——画布比例、`maxRatio`、权重差距、卡片数量。
`targetUniformity` 让你给出目标值，拿到的是最接近的可达解。

同一块画布实测（1414×1304，真实权重）：

| 目标规整度 | 实际达到 | 逆序 |
|---|---|---|
| 60% | **61%** | 16 |
| 70% | 72% | 0 |
| 80% | 78% | 0 |
| 90% | 89% | 0 |
| 100% | **94%** | 0 |

在这块画布上低于 61% 是到不了的。想更低，只能换更宽的画布、放宽 `maxRatio`，或者给更大的 `fidelity` 预算。

可视化 demo 在 [demo/index.html](demo/index.html)（`npx serve .`）。

## 什么时候会失败

库会如实报告，而不是硬凑：

| 情况 | 现象 | 处理 |
|---|---|---|
| 画布比例极端（如 1600×400） | `stats.over > 0` | 换容器比例，或改用 `masonry()` |
| 权重比 > 约 30 倍 | 部分卡面积漂移 | 先把权重压一压（如取 `log`） |
| 卡片超过约 100 张 | 变慢 | 减少 `restarts`，或改用 `masonry()` |

## 瀑布流兜底

```js
import { masonry } from 'tilefit';
const { boxes, height } = masonry(items, { width: 1200, columnWidth: 300 });
```

不铺满、底部参差，但可以无限往下排——适合卡片特别多或视口特别窄的场景。

## 原理

guillotine 切分 + 随机方向 + 多目标择优。

1. 权重归一化成面积，使 `Σ面积 = 画布面积`（这一步保证零缝隙）
2. 递归切分：枚举所有「切点 × 方向」，按面积误差排序，在前几个里随机选
3. 每张卡有最小边长 `√(面积/最大比例)`；切点保持在可行区间内，所以比例永远不会越界
4. 固定种子跑 `restarts` 次，然后过滤：比例 → 顺序 → 面积忠实度，再按 规整度 → 贯穿线 → 逆序 排序取用

为什么必须随机：如果强制顺序完全正确，唯一合法的切序就是“先横后竖”，
结果就是一条条全宽横带——正是要避免的东西。
完整推导见 [docs/algorithm.zh-CN.md](docs/algorithm.zh-CN.md)。

## 开发

```bash
npm test        # 225 条不变量测试
npx serve .     # 打开 demo/index.html
```

源码注释为中文，文档中英双语。

## License

MIT
