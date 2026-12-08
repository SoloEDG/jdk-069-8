import type { FloatIssue, LoomDocument, Side } from '../../../shared/document';
import { buildOptics, transmission, type Region } from '../lib/transmission';
import { buildAngles, obliqueFrom, type ShadingSetup } from './setup';

/** 局部对照窗口：8×8 织点，步长 4。 */
export const windowCells = { rows: 8, ends: 8, stride: 4 };
/** 正面密度差在该范围内即视为“看似同样稠密” */
export const densityTolerance = 0.015;

export interface RegionReport {
  region: Region;
  /** 正面表观密度 = 1 − 最接近正入射角度的透射率 */
  density: number;
  /** 每个观测角的透射率（0–1），按来光方向分列 */
  curves: Record<Side, number[]>;
  /** 夜间侧全部观测角中的最大透射率 */
  night: number;
  /** 白天侧斜照角中的最小透射率 */
  day: number;
  nightPass: boolean;
  dayPass: boolean;
  /** 现有浮线限制下该区域可织 */
  weavable: boolean;
}

const sides: Side[] = ['face', 'back'];

function issueOverlaps(issue: FloatIssue, region: Region): boolean {
  const issueRows = issue.axis === 'warp' ? issue.length : 1;
  const issueEnds = issue.axis === 'weft' ? issue.length : 1;
  return issue.start.row < region.row + region.rows
    && issue.start.row + issueRows > region.row
    && issue.start.end < region.end + region.ends
    && issue.start.end + issueEnds > region.end;
}

export function regionsOverlap(a: Region, b: Region): boolean {
  return a.row < b.row + b.rows && b.row < a.row + a.rows
    && a.end < b.end + b.ends && b.end < a.end + a.ends;
}

/** 从实际织点生成方向遮光检查：逐窗口、逐方向、逐观测角计算透射，并套用夜/昼阈值与浮线限制。 */
export function scanRegions(document: LoomDocument, issues: FloatIssue[], setup: ShadingSetup): RegionReport[] {
  const angles = buildAngles(setup);
  const oblique = angles.filter(angle => Math.abs(angle) >= obliqueFrom);
  const dayAngles = oblique.length ? oblique : angles;
  const densityAngle = angles.reduce((best, angle) => Math.abs(angle) < Math.abs(best) ? angle : best, angles[0]);
  const daySide: Side = setup.nightSide === 'face' ? 'back' : 'face';
  const optics = buildOptics(document, setup);
  const reports: RegionReport[] = [];
  for (let row = 0; row + windowCells.rows <= document.picks.length; row += windowCells.stride) {
    for (let end = 0; end + windowCells.ends <= document.warp.length; end += windowCells.stride) {
      const region: Region = { row, end, rows: windowCells.rows, ends: windowCells.ends };
      const curves: Record<Side, number[]> = { face: [], back: [] };
      for (const side of sides) curves[side] = angles.map(angle => transmission(optics, region, side, angle));
      const night = Math.max(...curves[setup.nightSide]);
      const day = Math.min(...dayAngles.map(angle => curves[daySide][angles.indexOf(angle)]));
      reports.push({
        region,
        density: 1 - curves.face[angles.indexOf(densityAngle)],
        curves,
        night,
        day,
        nightPass: night * 100 <= setup.nightMax[setup.nightSide],
        dayPass: day * 100 >= setup.dayMin[daySide],
        weavable: !issues.some(issue => issueOverlaps(issue, region)),
      });
    }
  }
  return reports;
}

/**
 * 把两个看似同样稠密的局部配成一对对照：
 * 正面密度几乎相同、互不重叠，且斜照透射差异最大的一对窗口。
 * 评分以斜照透射平均差为主，夜/昼判定不同各加 2 个百分点，
 * 让对照优先落在当前阈值的分界上（同密却一过一不过）。
 */
export function findContrastPair(reports: RegionReport[], setup: ShadingSetup): [RegionReport, RegionReport] | null {
  const angles = buildAngles(setup);
  const obliqueIndex = angles
    .map((angle, index) => Math.abs(angle) >= obliqueFrom ? index : -1)
    .filter(index => index >= 0);
  const useIndex = obliqueIndex.length ? obliqueIndex : angles.map((_, index) => index);
  let best: [RegionReport, RegionReport] | null = null;
  let bestScore = 0.004; // 斜照透射至少相差 0.4 个百分点才值得对照
  for (let i = 0; i < reports.length; i++) {
    for (let j = i + 1; j < reports.length; j++) {
      const a = reports[i];
      const b = reports[j];
      if (regionsOverlap(a.region, b.region)) continue;
      if (Math.abs(a.density - b.density) > densityTolerance) continue;
      let divergence = 0;
      for (const side of sides) {
        let sum = 0;
        for (const index of useIndex) sum += Math.abs(a.curves[side][index] - b.curves[side][index]);
        divergence = Math.max(divergence, sum / useIndex.length);
      }
      const score = divergence
        + (a.nightPass !== b.nightPass ? 0.02 : 0)
        + (a.dayPass !== b.dayPass ? 0.02 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = [a, b];
      }
    }
  }
  return best;
}

export function regionLabel(region: Region): string {
  return `行 ${region.row + 1}–${region.row + region.rows} · 经 ${region.end + 1}–${region.end + region.ends}`;
}
