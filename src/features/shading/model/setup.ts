import type { Side } from '../../../shared/document';

/** 方向遮光检查的输入：四类纱直径、织距、一组等间隔观测角，以及按来光方向分别给出的亮度阈值。 */
export interface ShadingSetup {
  /** 每种纱的直径（mm），顺序与 document.yarns 一致 */
  diameters: number[];
  /** 相邻经线中心距（mm） */
  pitchX: number;
  /** 相邻纬线中心距（mm） */
  pitchY: number;
  /** 观测角起点（°，相对布面法线，在经纱所在的竖直面内量取） */
  start: number;
  /** 观测角等间隔步长（°） */
  step: number;
  /** 观测角个数 */
  count: number;
  /** 夜间观察所在的一侧（灯点在另一侧，光线朝该侧出射） */
  nightSide: Side;
  /** 夜间透射亮度上限（%），按来光方向分别设置 */
  nightMax: Record<Side, number>;
  /** 白天斜照透射下限（%），按来光方向分别设置 */
  dayMin: Record<Side, number>;
}

export const diameterBounds = { min: 0.05, max: 0.8 };
export const pitchBounds = { min: 0.1, max: 2 };
export const angleBounds = { min: -75, max: 75, maxCount: 25 };
/** |θ| 达到该值即视为斜照 */
export const obliqueFrom = 30;

export const defaultSetup: ShadingSetup = {
  diameters: [0.38, 0.36, 0.42, 0.33],
  pitchX: 0.4,
  pitchY: 0.42,
  start: 0,
  step: 15,
  count: 5,
  nightSide: 'face',
  nightMax: { face: 7, back: 7 },
  dayMin: { face: 1.5, back: 1.5 },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 生成等间隔观测角（°）。 */
export function buildAngles(setup: ShadingSetup): number[] {
  const count = clamp(Math.round(setup.count) || 1, 1, angleBounds.maxCount);
  const step = clamp(Math.abs(setup.step) || 1, 0.5, 45);
  const start = clamp(setup.start || 0, angleBounds.min, angleBounds.max);
  return Array.from({ length: count }, (_, index) => clamp(start + index * step, angleBounds.min, angleBounds.max));
}

export function setDiameter(setup: ShadingSetup, index: number, value: number): ShadingSetup {
  if (index < 0 || !Number.isFinite(value)) return setup;
  const diameter = clamp(value, diameterBounds.min, diameterBounds.max);
  if (setup.diameters[index] === diameter) return setup;
  const diameters = setup.diameters.slice();
  diameters[index] = diameter;
  return { ...setup, diameters };
}

export function setPitch(setup: ShadingSetup, key: 'pitchX' | 'pitchY', value: number): ShadingSetup {
  if (!Number.isFinite(value)) return setup;
  const pitch = clamp(value, pitchBounds.min, pitchBounds.max);
  return setup[key] === pitch ? setup : { ...setup, [key]: pitch };
}

export function setAngleField(setup: ShadingSetup, key: 'start' | 'step' | 'count', value: number): ShadingSetup {
  if (!Number.isFinite(value)) return setup;
  return setup[key] === value ? setup : { ...setup, [key]: value };
}

export function setNightSide(setup: ShadingSetup, side: Side): ShadingSetup {
  return setup.nightSide === side ? setup : { ...setup, nightSide: side };
}

export function setThreshold(setup: ShadingSetup, kind: 'nightMax' | 'dayMin', side: Side, value: number): ShadingSetup {
  if (!Number.isFinite(value)) return setup;
  const percent = clamp(value, 0, 100);
  return setup[kind][side] === percent ? setup : { ...setup, [kind]: { ...setup[kind], [side]: percent } };
}
