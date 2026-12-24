import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { STORY } from '../content/story';
import type { CostResult } from '../sim/costs';
import { DESIGN_IDS, type DesignId } from '../sim/types';
import { clock, count } from './format';
import type { Result } from './results';

const colour = (id: DesignId) => `var(--${id})`;
export type Tip = { x: number; y: number; body: ReactNode } | null;

export function Frame({ title, note, children, tip, busy }: { title: string; note?: ReactNode; children: ReactNode; tip?: Tip; busy?: boolean }) {
  return (
    <figure className={`chart${busy ? ' busy' : ''}`}>
      <figcaption>
        <h3>{title}</h3>
        {note && <p>{note}</p>}
      </figcaption>
      <div className="plot">
        {children}
        {tip && (
          <div className="tip" style={{ left: `${tip.x}%`, top: tip.y, transform: `translate(${tip.x > 60 ? '-104%' : '4%'}, -50%)` }}>
            {tip.body}
          </div>
        )}
      </div>
    </figure>
  );
}

export const niceMax = (v: number, ticks = 4) => {
  const raw = v / ticks || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 3, 4, 5, 10].find((m) => m * mag >= raw)! * mag;
  return { step, max: Math.ceil(v / step - 1e-9) * step };
};
export const ticksTo = (max: number, step: number) => Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);

const LEFT = 126;
const narrow = matchMedia('(max-width: 700px)');
/** Drawing width. Narrow screens get a smaller one, so text isn't shrunk with the chart. */
const useWidth = (wide: number) =>
  useSyncExternalStore((tell) => {
    narrow.addEventListener('change', tell);
    return () => narrow.removeEventListener('change', tell);
  }, () => narrow.matches) ? 380 : wide;

/** Middle 80% of trips as a bar, with the median and average marked. */
export function TripRanges({ data, busy, note }: { data: Partial<Record<DesignId, Result>>; busy: boolean; note: string }) {
  const W = useWidth(660);
  const [tip, setTip] = useState<Tip>(null);
  const rows = DESIGN_IDS.filter((id) => data[id]?.hour.trip.n);
  const top = Math.max(60, ...rows.map((id) => data[id]!.hour.trip.p90)) / 60;
  const { max, step } = niceMax(top, 5);
  const x = (s: number) => LEFT + (s / 60 / max) * (W - LEFT - 40);
  const row = 40;
  const H = DESIGN_IDS.length * row + 34;
  return (
    <Frame title="How long a trip takes" note={note} tip={tip} busy={busy}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trip time by design: 10th percentile, median, average and 90th percentile. Values are in the table below.">
        {ticksTo(max, step).map((m) => (
          <g key={m}>
            <line x1={x(m * 60)} x2={x(m * 60)} y1={4} y2={H - 26} className={m ? 'grid' : 'axis'} />
            <text x={x(m * 60)} y={H - 10} textAnchor="middle" className="tick">{m}{m === max ? ' min' : ''}</text>
          </g>
        ))}
        {rows.map((id) => {
          const i = DESIGN_IDS.indexOf(id);
          const { trip, wait, ride, detours, stuck } = data[id]!.hour;
          const y = i * row + 22;
          return (
            <g key={id} onMouseLeave={() => setTip(null)} onMouseEnter={() => setTip({
              x: (x(trip.p90) / W) * 100, y: y + 6,
              body: <><b>{STORY[id].name}</b><span>Quickest 10% under {clock(trip.p10)}</span><span>Median {clock(trip.p50)}, average {clock(trip.mean)}</span><span>Slowest 10% over {clock(trip.p90)}</span><span>Of the average, {clock(wait)} waiting and {clock(ride)} moving</span>{detours > 0.001 && <span>{(detours * 100).toFixed(1)}% missed a stop or doubled back</span>}{stuck > 0 && <span>{count(stuck)} still travelling an hour later</span>}</>,
            })}>
              <rect x={0} y={y - row / 2} width={W} height={row} fill="transparent" />
              <text x={LEFT - 10} y={y + 4} textAnchor="end" className="name">{STORY[id].name}</text>
              <rect x={x(trip.p10)} y={y - 7} width={Math.max(2, x(trip.p90) - x(trip.p10))} height={14} rx={4} fill={colour(id)} opacity={0.35} />
              <rect x={x(trip.p50) - 2} y={y - 11} width={4} height={22} rx={2} fill={colour(id)} />
              <circle cx={x(trip.mean)} cy={y} r={4} fill="var(--surface)" stroke={colour(id)} strokeWidth={2} />
              <text x={x(trip.p90) + 8} y={y + 4} className="value">{clock(trip.p50)}</text>
            </g>
          );
        })}
      </svg>
      <p className="key"><i className="k-range" /> middle 80% of trips <i className="k-med" /> median, printed at right <i className="k-mean" /> average</p>
    </Frame>
  );
}

interface Series { id: DesignId; points: [number, number][]; end?: string }

/** Lines with a shared crosshair. */
function Lines({ series, xLabel, xFormat, yCap, xTicks, xMax }: { series: Series[]; xLabel: string; xFormat: (x: number) => string; yCap: number; xTicks: number[]; xMax: number }) {
  const W = useWidth(660);
  const svg = useRef<SVGSVGElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const H = 250;
  const [l, r, t, b] = [38, 16, 10, 40];
  const yTop = Math.min(yCap, Math.max(1, ...series.flatMap((s) => s.points.map((p) => p[1] / 60))));
  const { max, step } = niceMax(yTop, 4);
  const xMin = Math.min(...xTicks, 0);
  const x = (v: number) => l + ((v - xMin) / (xMax - xMin || 1)) * (W - l - r);
  const y = (s: number) => H - b - (Math.min(s / 60, max * 1.02) / max) * (H - t - b);
  const all = [...new Set(series.flatMap((s) => s.points.map((p) => p[0])))].sort((p, q) => p - q);
  const move = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const v = ((e.clientX - box.left) / box.width) * W;
    setAt(all.length ? all.reduce((p, q) => (Math.abs(x(q) - v) < Math.abs(x(p) - v) ? q : p)) : null);
  };
  const read = (s: Series, v: number) => {
    const p = s.points;
    if (!p.length || v < p[0][0] || v > p[p.length - 1][0]) return null;
    const i = Math.max(1, p.findIndex((q) => q[0] >= v));
    const [a, c] = [p[i - 1], p[i] ?? p[i - 1]];
    return c[0] === a[0] ? a[1] : a[1] + ((c[1] - a[1]) * (v - a[0])) / (c[0] - a[0]);
  };
  return (
    <>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerLeave={() => setAt(null)} role="img" aria-label={`Median trip time in minutes against ${xLabel}`}>
        {ticksTo(max, step).map((m) => (
          <g key={m}>
            <line x1={l} x2={W - r} y1={y(m * 60)} y2={y(m * 60)} className={m ? 'grid' : 'axis'} />
            <text x={l - 6} y={y(m * 60) + 4} textAnchor="end" className="tick">{m}</text>
          </g>
        ))}
        {xTicks.map((v) => <text key={v} x={x(v)} y={H - 22} textAnchor="middle" className="tick">{xFormat(v)}</text>)}
        <text x={(W + l) / 2} y={H - 4} textAnchor="middle" className="tick">{xLabel}</text>
        {at !== null && <line x1={x(at)} x2={x(at)} y1={t} y2={H - b} className="cross" />}
        {series.map((s) => (
          <g key={s.id}>
            <polyline points={s.points.map((p) => `${x(p[0])},${y(p[1])}`).join(' ')} fill="none" stroke={colour(s.id)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {s.end && s.points.length > 0 && (() => {
              const [px, py] = [x(s.points[s.points.length - 1][0]), y(s.points[s.points.length - 1][1])];
              return <path d={`M${px - 4},${py - 4}l8,8m0,-8l-8,8`} stroke={colour(s.id)} strokeWidth={2.5} strokeLinecap="round" />;
            })()}
          </g>
        ))}
      </svg>
      {at !== null && (
        <div className="tip" style={{ left: `${(x(at) / W) * 100}%`, top: 60, transform: `translateX(${x(at) > W * 0.55 ? '-106%' : '6%'})` }}>
          <b>{xFormat(at)} {xLabel}</b>
          {series.map((s) => {
            const v = read(s, at);
            return <span key={s.id}><i style={{ background: colour(s.id) }} />{STORY[s.id].name}: {v === null ? 'overwhelmed' : clock(v)}</span>;
          })}
        </div>
      )}
      <Legend />
    </>
  );
}

export const Legend = () => (
  <p className="key">
    {DESIGN_IDS.map((id) => <span key={id}><i style={{ background: colour(id) }} />{STORY[id].name}</span>)}
  </p>
);

export function CrowdCurve({ data }: { data: Partial<Record<DesignId, Result>> }) {
  const series: Series[] = DESIGN_IDS.flatMap((id) => {
    const c = data[id]?.capacity;
    if (!c) return [];
    return [{ id, points: c.points.filter((p) => p.copes).map((p): [number, number] => [p.perHour, p.median]), end: c.atLeast ? undefined : 'full' }];
  });
  const top = Math.max(1000, ...series.flatMap((s) => s.points.map((p) => p[0])));
  const { max, step } = niceMax(top, 5);
  // A long line starts higher, so it needs more headroom before a crowded one runs off the top.
  const quiet = Math.max(0, ...series.map((s) => s.points[0]?.[1] ?? 0));
  const sweeping = DESIGN_IDS.some((id) => !data[id]?.capacity || data[id]!.sweeping);
  return (
    <Frame title="What happens as it gets busier" note={sweeping ? 'Trying busier and busier hours…' : 'Median trip in minutes. A line ends with a cross where crowds start to grow without limit.'}>
      <Lines series={series} xLabel="riders an hour" xFormat={(v) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}K` : `${v}`)} yCap={quiet > 600 ? 60 : 30} xTicks={ticksTo(max, step)} xMax={max} />
    </Frame>
  );
}

export function ByDistance({ data, busy }: { data: Partial<Record<DesignId, Result>>; busy: boolean }) {
  const series: Series[] = DESIGN_IDS.flatMap((id) =>
    data[id] ? [{ id, points: data[id]!.hour.byHops.map((s, i): [number, number] => [i + 1, s]).filter((p) => Number.isFinite(p[1])) }] : [],
  );
  const n = Math.max(2, ...series.map((s) => s.points.length));
  return (
    <Frame title="Short trips and long ones" busy={busy} note="Median trip in minutes, by how many stations away it is. Stopping costs a little at every station, so the gap widens with distance.">
      <Lines series={series} xLabel="stations travelled" xFormat={(v) => `${v}`} yCap={60} xTicks={ticksTo(n, n > 12 ? 2 : 1)} xMax={n} />
    </Frame>
  );
}

export interface BarRow { id: DesignId; value: number; part?: number; text: string; tip: ReactNode }

export function Bars({ title, note, rows: given, busy, partLabel, wide }: { wide?: boolean; title: string; note?: string; rows: BarRow[]; busy?: boolean; partLabel?: string }) {
  const [tip, setTip] = useState<Tip>(null);
  const rows = given.filter((r) => Number.isFinite(r.value));
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  const w = useWidth(wide ? 660 : 450);
  const row = 30;
  const x = (v: number) => (v / max) * (w - LEFT - 62);
  return (
    <Frame title={title} note={note} tip={tip} busy={busy}>
      <svg viewBox={`0 0 ${w} ${DESIGN_IDS.length * row + 6}`} role="img" aria-label={`${title}. Values are in the table below.`}>
        <line x1={LEFT} x2={LEFT} y1={0} y2={DESIGN_IDS.length * row + 4} className="axis" />
        {rows.map((r) => {
          const y = DESIGN_IDS.indexOf(r.id) * row + 7;
          const part = r.part ? x(r.part) : 0;
          const rest = Math.max(1, x(r.value) - part - (part ? 2 : 0));
          return (
            <g key={r.id} onMouseEnter={() => setTip({ x: ((LEFT + x(r.value)) / w) * 100, y: y + 8, body: r.tip })} onMouseLeave={() => setTip(null)}>
              <rect x={0} y={y - 7} width={w} height={row} fill="transparent" />
              <text x={LEFT - 10} y={y + 12} textAnchor="end" className="name">{STORY[r.id].name}</text>
              <path d={bar(LEFT, y, rest, 16, part ? 0 : 4)} fill={colour(r.id)} />
              {part > 0 && <path d={bar(LEFT + rest + 2, y, part, 16, 4)} fill={colour(r.id)} opacity={0.45} />}
              <text x={LEFT + rest + (part ? part + 2 : 0) + 7} y={y + 12} className="value">{r.text}</text>
            </g>
          );
        })}
      </svg>
      {partLabel && <p className="key"><i className="k-solid" /> everything else <i className="k-pale" /> {partLabel}</p>}
    </Frame>
  );
}
const bar = (x: number, y: number, w: number, h: number, r: number) => {
  const q = Math.min(r, w);
  return `M${x},${y}h${w - q}q${q},0 ${q},${q}v${h - 2 * q}q0,${q} ${-q},${q}h${-(w - q)}z`;
};

export type CostMap = Partial<Record<DesignId, CostResult>>;
