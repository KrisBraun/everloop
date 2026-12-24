import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { STORY } from '../content/story';
import type { Params } from '../sim/params';
import { cheapest, copes as enough, costOf, type Option, type Rival, RIVALS, trainCounts } from '../sim/versus';
import type { VersusJob } from '../versusWorker';
import { Frame, niceMax, type Tip, ticksTo } from './charts';
import { clock, count, fare, money, watts } from './format';

type Runs = Record<Rival, Option[]>;
const NONE: Runs = { slip: [], sleeve: [] };
const AT_ONCE = 4;

/** Tries both designs at each train count in the background, a few at a time, once the page is otherwise idle. */
function useVersus(p: Params, idle: boolean): { runs: Runs; left: number } {
  const key = JSON.stringify([p.scale, p.seed, p.world, p.crowd, { ...p.slip, front: false }, p.sleeve]);
  const [state, setState] = useState<{ key: string; runs: Runs; left: number }>({ key: '', runs: NONE, left: 1 });
  const done = state.key === key && state.left === 0;
  useEffect(() => {
    if (!idle || done) return;
    const jobs = RIVALS.flatMap((id) => trainCounts(id, p).map((trains): VersusJob => ({ id, params: p, trains })));
    const workers = new Set<Worker>();
    let left = jobs.length;
    setState({ key, runs: NONE, left });
    const next = () => {
      const job = jobs.shift();
      if (!job) return;
      const w = new Worker(new URL('../versusWorker.ts', import.meta.url), { type: 'module' });
      workers.add(w);
      const finish = (o: Option | null) => {
        w.terminate();
        workers.delete(w);
        left--;
        setState((x) => ({ key, left, runs: o ? { ...x.runs, [job.id]: [...x.runs[job.id], o].sort((a, b) => a.trains - b.trains) } : x.runs }));
        next();
      };
      w.onmessage = (m: MessageEvent<Option | null>) => finish(m.data);
      w.onerror = (err) => {
        console.error(job.id, job.trains, err.message);
        finish(null);
      };
      w.postMessage(job);
    };
    for (let i = 0; i < AT_ONCE; i++) next();
    return () => workers.forEach((w) => w.terminate());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, idle]);
  return state.key === key ? state : { runs: NONE, left: 1 };
}

/** Axis labels, short enough to fit beside the chart. */
const dollars = (v: number) => (!v ? '0' : v >= 1000 ? `$${+(v / 1000).toFixed(2)}B` : `$${v}M`);

const every = (o: Option) => {
  const s = Math.round(o.headway);
  return `every ${s < 120 ? `${s} seconds` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`}`;
};

export function Versus({ p, idle }: { p: Params; idle: boolean }) {
  const { runs, left } = useVersus(p, idle);
  const need = p.crowd.perHour;
  const rows = useMemo(() => RIVALS.flatMap((id) => runs[id].map((o) => ({ id, o, c: costOf(id, p, o), copes: enough(p, o) }))), [runs, p]);
  const best = { slip: cheapest('slip', p, runs.slip), sleeve: cheapest('sleeve', p, runs.sleeve) };
  const tip = ({ id, o, c, copes }: (typeof rows)[number]) => (
    <>
      <b>{STORY[id].name}, {o.trains} trains each way</b>
      <span>One {every(o)}, {o.cars} main {o.cars === 1 ? 'car' : 'cars'} each</span>
      <span>Carries {o.atLeast ? 'over ' : ''}{count(o.capacity)} riders an hour</span>
      {copes ? <span>Average trip {clock(o.hour.trip.mean)}</span> : <span>Too few for {count(need)} an hour</span>}
      <span>{money(c.capital.total)} to build, {money(c.yearly.total)} a year to run</span>
      <span>{money(c.allIn)} a year all in</span>
    </>
  );
  const plot = (x: (r: (typeof rows)[number]) => number, y: (r: (typeof rows)[number]) => number, keep: (r: (typeof rows)[number]) => boolean = () => true) =>
    RIVALS.map((id) => ({ id, points: rows.filter((r) => r.id === id && keep(r)).map((r) => ({ x: x(r), y: y(r), copes: r.copes, key: r.o.trains, label: r.o === best[r.id] ? `${r.o.trains} trains` : '', tip: tip(r) })) }));
  return (
    <section className="versus">
      <h2>More trains, or a sleeve?</h2>
      <Verdict p={p} runs={runs} left={left} />
      <p>Both designs add a car at the back of the train. The simple one is limited by a single opening; the sleeve needs a wider tunnel. Trains get shorter as they get more frequent, so the total number of seats stays about the same. To try a wider opening, or a double-deck one, change “People through one opening” on the slip train. Hollow dots can't carry the {count(need)} riders an hour set above with 10% to spare.</p>
      <div className={`charts three${left ? ' working' : ''}`}>
        <Dots title="How many people it can carry" note="Riders an hour" xLabel="trains each way" series={plot((r) => r.o.trains, (r) => r.o.capacity)} yText={(v) => (v >= 1000 ? `${v / 1000}k` : String(v))} line={need} />
        <Dots title="What carrying them costs" note="A year, with building spread over time" xLabel="riders an hour it can carry" series={plot((r) => r.o.capacity, (r) => r.c.allIn)} xText={(v) => (v >= 1000 ? `${v / 1000}k` : String(v))} yText={dollars} />
        <Dots title="What the money buys riders" note="Average trip in minutes, where everyone can be carried" xLabel="cost a year, all in" fit series={plot((r) => r.c.allIn, (r) => r.o.hour.trip.mean / 60, (r) => r.copes)} xText={dollars} yText={String} />
      </div>
      <details className="numbers">
        <summary>All the options</summary>
        <div className="scroll">
          <table>
            <thead><tr><th scope="col" /><th scope="col">Trains each way</th><th scope="col">One every</th><th scope="col">Main cars</th><th scope="col">Can carry</th><th scope="col">Average trip</th><th scope="col">Slowest 10%</th><th scope="col">Build</th><th scope="col">Run, per year</th><th scope="col">All in, per year</th><th scope="col">Per trip</th><th scope="col">Energy per person-km</th></tr></thead>
            <tbody>{rows.map(({ id, o, c, copes }) => (
              <tr key={id + o.trains}><th scope="row">{STORY[id].name}</th><td>{o.trains}</td><td>{clock(o.headway)}</td><td>{o.cars}</td><td>{o.atLeast ? '>' : ''}{count(o.capacity)}</td>
                <td>{copes ? clock(o.hour.trip.mean) : 'too busy'}</td><td>{copes ? clock(o.hour.trip.p90) : '–'}</td><td>{money(c.capital.total)}</td><td>{money(c.yearly.total)}</td><td>{money(c.allIn)}</td><td>{copes ? fare(c.perTrip) : '–'}</td><td>{copes ? watts(c.kWhPerPersonKm) : '–'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

/** The answer in words: the cheapest way for each design to carry today's riders. */
function Verdict({ p, runs, left }: { p: Params; runs: Runs; left: number }) {
  if (left) {
    const tried = RIVALS.flatMap((id) => trainCounts(id, p));
    return <p className="headline" role="status">Trying both with {Math.min(...tried)} to {Math.max(...tried)} trains each way…</p>;
  }
  const need = `${count(p.crowd.perHour)} riders an hour`;
  const [a, b] = RIVALS.map((id) => cheapest(id, p, runs[id]));
  if (!a && !b) return <p className="headline">Neither can carry {need}, even at the most trains tried.</p>;
  if (!a || !b) return <p className="headline">Only the {(a ? STORY.slip : STORY.sleeve).name.toLowerCase()} can carry {need}. It takes {(a ?? b)!.trains} trains each way, one {every((a ?? b)!)}.</p>;
  const [ca, cb] = [costOf('slip', p, a), costOf('sleeve', p, b)];
  const gap = Math.round((ca.allIn / cb.allIn - 1) * 100);
  const saved = Math.round(b.hour.trip.mean - a.hour.trip.mean);
  const how = (o: Option) => `${o.trains} trains each way, one ${every(o)}`;
  return (
    <p className="headline">
      To carry {need} most cheaply, the slip train needs {how(a)}, and the sleeve train {how(b)}.{' '}
      {gap === 0 ? 'They cost about the same all in' : `The slip train costs ${Math.abs(gap)}% ${gap > 0 ? 'more' : 'less'} a year all in`}
      {ca.capital.total < cb.capital.total ? `, ${money(cb.capital.total - ca.capital.total)} less to build` : ''}
      {Math.abs(saved) < 3 ? ', and trips take about as long.' : `, and its average trip is ${clock(Math.abs(saved))} ${saved > 0 ? 'shorter' : 'longer'}.`}
    </p>
  );
}

interface Dot { x: number; y: number; copes: boolean; key: number; label: string; tip: ReactNode }
function Dots({ title, note, xLabel, series, xText = String, yText, line, fit }: {
  title: string; note: string; xLabel: string; series: { id: Rival; points: Dot[] }[]; xText?: (v: number) => string; yText: (v: number) => string; line?: number; /** Start the bottom axis near the data instead of at zero. */ fit?: boolean;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const [W, H] = [400, 250];
  const [l, r, t, b] = [50, 20, 12, 40];
  const all = series.flatMap((s) => s.points);
  const most = Math.max(1, ...all.map((d) => d.x));
  const low = fit && all.length ? Math.min(...all.map((d) => d.x)) : 0;
  const { step } = niceMax(Math.max(1, most - low), 4);
  const [from, to] = [Math.floor(low / step) * step, Math.ceil(most / step - 1e-9) * step];
  const ys = niceMax(Math.max(1, line ?? 0, ...all.map((d) => d.y)), 4);
  const x = (v: number) => l + ((v - from) / (to - from || 1)) * (W - l - r);
  const y = (v: number) => H - b - (v / ys.max) * (H - t - b);
  const colour = (id: Rival) => `var(--${id})`;
  return (
    <Frame title={title} note={note} tip={tip}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} against ${xLabel}, for the slip train and the sleeve train. Values are in the table below.`}>
        {ticksTo(ys.max, ys.step).map((v) => (
          <g key={v}>
            <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} className={v ? 'grid' : 'axis'} />
            <text x={l - 6} y={y(v) + 4} textAnchor="end" className="tick">{yText(v)}</text>
          </g>
        ))}
        {ticksTo(to - from, step).map((d) => d + from).map((v) => <text key={v} x={x(v)} y={H - 22} textAnchor="middle" className="tick">{xText(v)}</text>)}
        <text x={(W + l) / 2} y={H - 4} textAnchor="middle" className="tick">{xLabel}</text>
        {line !== undefined && line > 0 && <line x1={l} x2={W - r} y1={y(line)} y2={y(line)} className="need" />}
        {series.map((s) => (
          <g key={s.id}>
            <polyline points={s.points.map((d) => `${x(d.x)},${y(d.y)}`).join(' ')} fill="none" stroke={colour(s.id)} strokeWidth={2} strokeLinejoin="round" />
            {s.points.map((d) => (
              <g key={d.key} onMouseEnter={() => setTip({ x: (x(d.x) / W) * 100, y: Math.max(60, (y(d.y) / H) * 200), body: d.tip })} onMouseLeave={() => setTip(null)}>
                <circle cx={x(d.x)} cy={y(d.y)} r={12} fill="transparent" />
                <circle cx={x(d.x)} cy={y(d.y)} r={4.5} fill={d.copes ? colour(s.id) : 'var(--surface)'} stroke={d.copes ? 'var(--surface)' : colour(s.id)} strokeWidth={2} />
                {d.label && <text x={x(d.x)} y={y(d.y) + (s.id === 'slip' ? 20 : -11)} textAnchor={x(d.x) > W - 60 ? 'end' : x(d.x) < l + 30 ? 'start' : 'middle'} className="dot-label">{d.label}</text>}
              </g>
            ))}
          </g>
        ))}
      </svg>
      <p className="key">
        {RIVALS.map((id) => <span key={id}><i style={{ background: colour(id) }} />{STORY[id].name}</span>)}
        {line !== undefined && line > 0 && <span>Dashed: riders today</span>}
        <span>Labelled: cheapest that copes</span>
      </p>
    </Frame>
  );
}
