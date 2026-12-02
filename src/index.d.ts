export interface LayoutItem {
  id?: string | number;
  /** 面积权重，相对值即可。省略视为 1 */
  weight?: number;
}

export interface LayoutOptions {
  width: number;
  height: number;
  /** 单卡最大宽高比，硬约束。默认 2.2 */
  maxRatio?: number;
  /** 允许的乱序上限（相对卡片对数）。默认 0.10 */
  tolerance?: number;
  /** 单卡面积错位上限，占画布比例。默认 0.06 */
  fidelity?: number;
  /** 期望的规整度（0~1）；不传则尽量低 */
  targetUniformity?: number | null;
  /** 取第几好的解（0=最优）。用于「换一种排法」 */
  pick?: number;
  /** 期望顺序，支持下标或 id */
  order?: Array<string | number> | null;
  /** 随机种子，同输入同输出。默认 1 */
  seed?: number;
  /** 随机重启次数。默认 800 */
  restarts?: number;
  /** 每层随机取前几个切法。默认 4 */
  branch?: number;
  /** 舒适比例区间，仅统计。默认 [0.58, 1.86] */
  comfort?: [number, number];
}

export interface Box {
  id: string | number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutStats {
  /** 超出 maxRatio 的卡数，正常为 0 */
  over: number;
  /** 在 maxRatio 内但不在舒适区间的卡数 */
  bad: number;
  /** 逆序对数 */
  inversions: number;
  /** 逆序比例 = inversions / 卡片对数 */
  tolerance: number;
  /** 行内等高比例，1 = 整齐横排，越小越错落 */
  uniformity: number;
  /** 拉满整个画布的接缝数 */
  throughLines: number;
  /** 本次取的是第几好的解 */
  pick?: number;
  /** 本次可选解的总数 */
  total?: number;
  /** 最大单卡面积错位，占画布比例 */
  areaError: number;
  /** 比例约束是否全部满足 */
  satisfied: boolean;
  /** 乱序是否在 tolerance 之内 */
  toleranceMet: boolean;
  cap?: number;
  allowed?: number;
  columns?: number;
  columnWidth?: number;
}

export function layout(items: Array<LayoutItem | number>, opts: LayoutOptions): {
  boxes: Box[];
  stats: LayoutStats;
};

export interface MasonryOptions {
  width: number;
  height?: number;
  columnWidth?: number;
  columns?: number;
  gap?: number;
  maxRatio?: number;
}

export function masonry(items: Array<LayoutItem | number>, opts: MasonryOptions): {
  boxes: Box[];
  height: number;
  stats: LayoutStats;
};
