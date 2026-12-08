import type { LoomDocument, Side } from '../../../shared/document';
import { warpOnTop } from '../../weave/model/crossings';
import type { ShadingSetup } from '../model/setup';

/** 布面上的局部区域（单位：织点）。 */
export interface Region {
  row: number;
  end: number;
  rows: number;
  ends: number;
}

/** 由实际织点层序推出的几何：纱线半径，以及每个织点处纬纱相对布面中面的深度。 */
export interface Optics {
  pitchX: number;
  pitchY: number;
  ends: number;
  rows: number;
  /** 每根经线的半径（mm） */
  warpRadius: number[];
  /** 每根纬线的半径（mm） */
  weftRadius: number[];
  /**
   * weftDepth[side][row * ends + end]：该织点处纬纱中心沿来光方向的深度（mm，迎光为负）。
   * 正、反面来光各用各的前后层：迎光上层由 warpOnTop(document, cell, side) 决定，
   * 因此同一织点在两个方向上的层序相反。
   */
  weftDepth: Record<Side, Float64Array>;
}

const sides: Side[] = ['face', 'back'];

export function buildOptics(document: LoomDocument, setup: ShadingSetup): Optics {
  const ends = document.warp.length;
  const rows = document.picks.length;
  const fallback = setup.diameters[0] ?? 0.25;
  const warpRadius = document.warp.map(yarn => (setup.diameters[yarn] ?? fallback) / 2);
  const weftRadius = document.picks.map(pick => (setup.diameters[pick.yarn] ?? fallback) / 2);
  const weftDepth: Record<Side, Float64Array> = {
    face: new Float64Array(rows * ends),
    back: new Float64Array(rows * ends),
  };
  for (const side of sides) {
    for (let row = 0; row < rows; row++) {
      for (let end = 0; end < ends; end++) {
        // 两层纱心间距 = 半径之和；上层为经纱时纬纱退到远层（+sep/2），否则贴着迎光层（−sep/2）
        const separation = warpRadius[end] + weftRadius[row];
        const warpNear = warpOnTop(document, { row, end }, side);
        weftDepth[side][row * ends + end] = warpNear ? separation / 2 : -separation / 2;
      }
    }
  }
  return { pitchX: setup.pitchX, pitchY: setup.pitchY, ends, rows, warpRadius, weftRadius, weftDepth };
}

const samplesPerThread = 3;

/**
 * 区域在某一来光方向、某一观测角下的透射率（透过光通量占比，0–1）。
 *
 * 观测面取经纱所在的竖直面，光线斜率为 tanθ：
 * - 纬纱轴向垂直于观测面，其阴影随所在层深度平移 z·tanθ —— 交织上下顺序因此挡住斜光；
 *   同一正面密度下，层序不同的两个区域会透出不同光量。
 * - 经纱轴向在观测面内，遮挡与角度无关。
 */
export function transmission(optics: Optics, region: Region, side: Side, thetaDeg: number): number {
  const theta = (thetaDeg * Math.PI) / 180;
  const tan = Math.tan(theta);
  const widen = 1 / Math.cos(theta); // 斜光下纱线阴影按 1/cosθ 加宽
  const { pitchX, pitchY, ends, rows, warpRadius, weftRadius } = optics;
  const depth = optics.weftDepth[side];
  let pass = 0;
  let total = 0;
  for (let i = 0; i < region.ends * samplesPerThread; i++) {
    const x0 = (region.end + (i + 0.5) / samplesPerThread) * pitchX;
    const near = Math.round(x0 / pitchX);
    let warpBlocked = false;
    for (let end = near - 1; end <= near + 1 && !warpBlocked; end++) {
      if (end >= 0 && end < ends && Math.abs(x0 - end * pitchX) <= warpRadius[end]) warpBlocked = true;
    }
    const column = Math.min(ends - 1, Math.max(0, Math.floor(x0 / pitchX)));
    for (let j = 0; j < region.rows * samplesPerThread; j++) {
      total++;
      if (warpBlocked) continue;
      const y0 = (region.row + (j + 0.5) / samplesPerThread) * pitchY;
      let blocked = false;
      for (let row = 0; row < rows; row++) {
        const y = y0 + depth[row * ends + column] * tan;
        if (Math.abs(y - row * pitchY) <= weftRadius[row] * widen) {
          blocked = true;
          break;
        }
      }
      if (!blocked) pass++;
    }
  }
  return total ? pass / total : 0;
}
