import { useMemo, useState, type CSSProperties } from 'react';
import { Blinds, LayoutGrid, SunMoon } from 'lucide-react';
import type { FloatIssue, LoomDocument, Side } from '../../../shared/document';
import { SideSwitch } from '../../inspection';
import {
  buildAngles, defaultSetup, obliqueFrom,
  setAngleField, setDiameter, setNightSide, setPitch, setThreshold,
} from '../model/setup';
import { findContrastPair, regionLabel, scanRegions, windowCells, type RegionReport } from '../model/regions';

const sideNames: Record<Side, string> = { face: '正面', back: '反面' };
const sides: Side[] = ['face', 'back'];

interface Props {
  document: LoomDocument;
  issues: FloatIssue[];
}

function statusOf(report: RegionReport): string {
  if (!report.weavable) return 'float';
  if (report.nightPass && report.dayPass) return 'both';
  if (report.nightPass) return 'night';
  if (report.dayPass) return 'day';
  return 'none';
}

function CompareCard({ report, nightSide, daySide, nightMax, dayMin, angles, scale }: {
  report: RegionReport;
  nightSide: Side;
  daySide: Side;
  nightMax: number;
  dayMin: number;
  angles: number[];
  scale: number;
}) {
  return (
    <article className="compare-card">
      <h4>{regionLabel(report.region)}</h4>
      <p className="density">正面密度 {(report.density * 100).toFixed(1)}%</p>
      {sides.map(side => {
        const threshold = (side === nightSide ? nightMax : dayMin) / 100;
        return (
          <div className="curve" key={side}>
            <p className="curve-label">
              {sideNames[side]}来光 · {side === nightSide ? `夜间 ≤ ${nightMax}%` : `白天 ≥ ${dayMin}%`}
            </p>
            <div className="bars">
              {angles.map((angle, index) => (
                <i key={angle}
                  style={{ height: `${Math.min(100, (report.curves[side][index] / scale) * 100)}%` }}
                  title={`${angle}°：${(report.curves[side][index] * 100).toFixed(1)}%`} />
              ))}
              <em className="threshold-line" style={{ bottom: `${Math.min(100, (threshold / scale) * 100)}%` }} />
            </div>
            <div className="bar-labels">{angles.map(angle => <span key={angle}>{angle}°</span>)}</div>
          </div>
        );
      })}
      <ul className="verdicts">
        <li data-ok={report.nightPass}>夜间遮光（实测 {(report.night * 100).toFixed(1)}%）</li>
        <li data-ok={report.dayPass}>白天空纹（实测 {(report.day * 100).toFixed(1)}%）</li>
        <li data-ok={report.weavable}>浮线可织</li>
      </ul>
    </article>
  );
}

export function ShadingSection({ document, issues }: Props) {
  const [setup, setSetup] = useState(defaultSetup);
  const angles = useMemo(() => buildAngles(setup), [setup]);
  const reports = useMemo(() => scanRegions(document, issues, setup), [document, issues, setup]);
  const pair = useMemo(() => findContrastPair(reports, setup), [reports, setup]);
  const daySide: Side = setup.nightSide === 'face' ? 'back' : 'face';
  const qualified = reports.filter(report => report.nightPass && report.dayPass && report.weavable);
  const nightCount = reports.filter(report => report.nightPass).length;
  const dayCount = reports.filter(report => report.dayPass).length;
  const weavableCount = reports.filter(report => report.weavable).length;
  const mapColumns = Math.max(1, Math.floor((document.warp.length - windowCells.ends) / windowCells.stride) + 1);

  const obliqueIndex = angles
    .map((angle, index) => Math.abs(angle) >= obliqueFrom ? index : -1)
    .filter(index => index >= 0);
  const useIndex = obliqueIndex.length ? obliqueIndex : angles.map((_, index) => index);
  const divergence = pair
    ? Math.max(...useIndex.flatMap(index => sides.map(side => Math.abs(pair[0].curves[side][index] - pair[1].curves[side][index]))))
    : 0;
  const scale = pair
    ? Math.max(0.05, ...sides.flatMap(side => [...pair[0].curves[side], ...pair[1].curves[side]]),
      setup.nightMax[setup.nightSide] / 100, setup.dayMin[daySide] / 100) * 1.08
    : 0.1;

  return (
    <section className="shading" aria-labelledby="shading-heading">
      <header className="page-heading shading-heading">
        <div><p className="kicker">SHADING</p><h2 id="shading-heading">方向遮光检查</h2></div>
        <p className="shading-note">由实际织点的层序逐角计算透射：正、反面来光各用各的前后层，斜光会被交织上下顺序遮挡；浮线限制沿用当前设定。</p>
      </header>

      <div className="shading-grid">
        <div className="panel shading-setup">
          <header className="panel-head">
            <div><p className="kicker">INPUT</p><h3>纱线与观测</h3></div>
            <Blinds size={18} aria-hidden="true" />
          </header>

          <p className="field-label">四类纱直径（mm）</p>
          <div className="diameter-grid">
            {document.yarns.map((yarn, index) => (
              <label className="diameter-field" key={yarn.name}>
                <i style={{ background: yarn.color }} aria-hidden="true" />
                <span>{yarn.name}</span>
                <input type="number" min={0.05} max={0.8} step={0.01}
                  value={setup.diameters[index] ?? ''}
                  onChange={event => setSetup(current => setDiameter(current, index, Number(event.target.value)))} />
              </label>
            ))}
          </div>

          <div className="pitch-grid">
            <label>经向织距 mm
              <input type="number" min={0.1} max={2} step={0.01} value={setup.pitchX}
                onChange={event => setSetup(current => setPitch(current, 'pitchX', Number(event.target.value)))} />
            </label>
            <label>纬向织距 mm
              <input type="number" min={0.1} max={2} step={0.01} value={setup.pitchY}
                onChange={event => setSetup(current => setPitch(current, 'pitchY', Number(event.target.value)))} />
            </label>
          </div>

          <p className="field-label">等间隔观测角（°）</p>
          <div className="angle-inputs">
            <label>起始
              <input type="number" min={-75} max={75} step={5} value={setup.start}
                onChange={event => setSetup(current => setAngleField(current, 'start', Number(event.target.value)))} />
            </label>
            <label>步长
              <input type="number" min={0.5} max={45} step={0.5} value={setup.step}
                onChange={event => setSetup(current => setAngleField(current, 'step', Number(event.target.value)))} />
            </label>
            <label>数量
              <input type="number" min={1} max={25} step={1} value={setup.count}
                onChange={event => setSetup(current => setAngleField(current, 'count', Number(event.target.value)))} />
            </label>
          </div>
          <p className="angle-preview">{angles.map(angle => `${angle}°`).join('　')}</p>

          <div className="night-side">
            <span className="field-label">夜间指定侧（灯点在另一侧）</span>
            <SideSwitch side={setup.nightSide} onSide={side => setSetup(current => setNightSide(current, side))} />
          </div>

          <p className="field-label">亮度阈值（%，按来光方向分别设置）</p>
          <div className="threshold-grid">
            {sides.map(side => (
              <label key={`night-${side}`}>夜间上限 · {sideNames[side]}来光
                <input type="number" min={0} max={100} step={0.5} value={setup.nightMax[side]}
                  onChange={event => setSetup(current => setThreshold(current, 'nightMax', side, Number(event.target.value)))} />
              </label>
            ))}
            {sides.map(side => (
              <label key={`day-${side}`}>白天下限 · {sideNames[side]}来光
                <input type="number" min={0} max={100} step={0.5} value={setup.dayMin[side]}
                  onChange={event => setSetup(current => setThreshold(current, 'dayMin', side, Number(event.target.value)))} />
              </label>
            ))}
          </div>
          <p className="field-label shading-rule">
            夜间：{sideNames[setup.nightSide]}来光全角 ≤ 上限；白天：{sideNames[daySide]}来光 |θ| ≥ {obliqueFrom}° 全角 ≥ 下限。
          </p>
        </div>

        <div className="panel shading-compare">
          <header className="panel-head">
            <div><p className="kicker">CONTRAST</p><h3>同密对照</h3></div>
            <SunMoon size={18} aria-hidden="true" />
          </header>
          {pair ? (
            <>
              <p className="pair-note">
                两处正面密度仅差 {(Math.abs(pair[0].density - pair[1].density) * 100).toFixed(1)} 个百分点，
                斜照透射最多相差 {(divergence * 100).toFixed(1)} 个百分点 —— 层序不同，挡住的斜光不同。
              </p>
              <div className="compare-pair">
                {pair.map(report => (
                  <CompareCard key={regionLabel(report.region)} report={report}
                    nightSide={setup.nightSide} daySide={daySide}
                    nightMax={setup.nightMax[setup.nightSide]} dayMin={setup.dayMin[daySide]}
                    angles={angles} scale={scale} />
                ))}
              </div>
            </>
          ) : <p className="pair-empty">未找到正面密度相同的一对区域，调整织样或角度后再看。</p>}
        </div>

        <div className="panel shading-regions">
          <header className="panel-head">
            <div><p className="kicker">REGIONS</p><h3>区域结论</h3></div>
            <LayoutGrid size={18} aria-hidden="true" />
          </header>
          <div className="counts">
            <div><b>{qualified.length}</b><span>满足两类照明且可织</span></div>
            <div><b>{reports.length}</b><span>检查区域</span></div>
          </div>
          <ul className="region-stats">
            <li>夜间遮光通过 {nightCount}</li>
            <li>白天空纹通过 {dayCount}</li>
            <li>浮线可织 {weavableCount}</li>
          </ul>
          <div className="region-map" style={{ gridTemplateColumns: `repeat(${mapColumns}, 1fr)` } as CSSProperties}>
            {reports.map(report => (
              <span key={regionLabel(report.region)} className="map-cell" data-status={statusOf(report)}
                title={`${regionLabel(report.region)}：夜间 ${(report.night * 100).toFixed(1)}% · 白天 ${(report.day * 100).toFixed(1)}%${report.weavable ? '' : ' · 浮线超限'}`} />
            ))}
          </div>
          <ul className="map-legend">
            <li><i data-status="both" />两类照明</li>
            <li><i data-status="night" />仅夜间</li>
            <li><i data-status="day" />仅白天</li>
            <li><i data-status="none" />均不满足</li>
            <li><i data-status="float" />浮线超限</li>
          </ul>
          <p className="field-label pass-caption">满足两类照明且布面可织的区域</p>
          {qualified.length ? (
            <ul className="pass-list">
              {qualified.map(report => <li key={regionLabel(report.region)}>{regionLabel(report.region)}</li>)}
            </ul>
          ) : <p className="pair-empty">当前参数下没有区域同时满足。</p>}
        </div>
      </div>
    </section>
  );
}
