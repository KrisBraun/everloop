import { STORY } from '../content/story';
import { costs } from '../sim/costs';
import type { Params, Scale } from '../sim/params';
import { DESIGN_IDS, type DesignId } from '../sim/types';
import type { Settings } from '../state';
import { Bars, ByDistance, type CostMap, CrowdCurve, TripRanges } from './charts';
import { Check } from './controls';
import { clock, count, fare, lineKm, money, share, watts } from './format';
import type { Results } from './results';

const SIZE: Record<Scale, string> = { city: 'City size', sketch: 'Small line' };

export function Compare({ s, results, stale, onBurst, names, basis }: { s: Settings; results: Results; stale: Set<string>; onBurst: (v: boolean) => void; names: string[]; basis: string }) {
  const now = results[s.scale];
  const busy = [...stale].some((k) => k.startsWith(s.scale));
  const cost = Object.fromEntries(
    (['city', 'sketch'] as const).map((scale) => [scale, Object.fromEntries(DESIGN_IDS.filter((id) => results[scale][id]).map((id) => [id, costs(id, s[scale], results[scale][id]!.hour)]))]),
  ) as Record<Scale, CostMap>;
  const { burst } = s.people[s.scale];
  const crowd = s.burstOn && burst.people > 0;
  const hour = crowd ? `A standard hour with ${count(burst.people)} extra people let out at ${names[burst.station]}.` : 'A standard hour, following everyone who sets out in it.';

  return (
    <section className="compare">
      <div className="compare-head">
        <h2>How they compare</h2>
        <Headline now={now} riders={s[s.scale].crowd.perHour} />
        <p>{basis}</p>
        <Check checked={s.burstOn} onChange={onBurst}>Include the stadium crowd in these charts</Check>
      </div>
      <div className="charts two">
        <TripRanges data={now} busy={busy} note={hour} />
        <CrowdCurve data={now} />
        <ByDistance data={now} busy={busy} />
        <Bars wide title="How many people it can carry" note="Riders an hour, both directions together, before crowds grow without limit."
          rows={DESIGN_IDS.filter((id) => now[id]?.capacity).map((id) => {
            const c = now[id]!.capacity!;
            return { id, value: c.perHour, text: `${c.atLeast && !now[id]!.sweeping ? '>' : ''}${count(c.perHour)}`, tip: <><b>{STORY[id].name}</b><span>{count(c.perHour)} riders an hour</span></> };
          })} />
      </div>
      {(['city', 'sketch'] as const).map((scale) => (
        <CostRow key={scale} scale={scale} data={cost[scale]} busy={[...stale].some((k) => k.startsWith(scale))} p={s[scale]} />
      ))}
      <Table now={now} cost={cost} scale={s.scale} />
    </section>
  );
}

/** One plain sentence with the main result. */
function Headline({ now, riders }: { now: Results['sketch']; riders: number }) {
  const all = DESIGN_IDS.filter((id) => now[id]);
  if (all.length < DESIGN_IDS.length) return <p className="headline">Working it out…</p>;
  const mid = (id: DesignId) => now[id]!.hour.trip.p50;
  if (all.every((id) => now[id]!.hour.trip.n === 0)) return <p className="headline">Nobody is travelling. Add some riders to compare the designs.</p>;
  const over = (id: DesignId) => {
    const c = now[id]!.capacity;
    return !!c && !now[id]!.sweeping && !c.atLeast && riders > c.perHour * 1.03;
  };
  const swamped = all.filter((id) => now[id]!.hour.stuck > 20 || over(id));
  const coping = all.filter((id) => !swamped.includes(id));
  if (!coping.length) return <p className="headline">None of the six can keep up with this many people. Crowds grow for as long as they keep coming.</p>;
  const best = coping.sort((a, b) => mid(a) - mid(b))[0];
  const saved = Math.round((1 - mid(best) / mid('subway')) * 100);
  return (
    <p className="headline">
      {best === 'subway' ? `The ordinary subway is quickest here: a typical trip takes ${clock(mid(best))}.`
        : `${STORY[best].name} ${best === 'pods' || best === 'collector' ? 'are' : 'is'} quickest: a typical trip takes ${clock(mid(best))}, against ${clock(mid('subway'))} on the subway${saved >= 1 ? `, ${saved}% less` : ''}.`}
      {swamped.length > 0 && ` Can't keep up: ${swamped.map((id) => STORY[id].name.toLowerCase()).join(', ')}.`}
    </p>
  );
}

function CostRow({ scale, data, busy, p }: { scale: Scale; data: CostMap; busy: boolean; p: Params }) {
  const ids = DESIGN_IDS.filter((id) => data[id]);
  return (
    <>
      <h3 className="size">{SIZE[scale]} <span>{p.world.stations} stations, {lineKm(p)} km round, {count(p.crowd.perHour)} riders an hour</span></h3>
      <div className="charts three">
        <Bars title="Cost to build" busy={busy} partLabel="side track and junctions" rows={ids.map((id) => {
          const { capital: c, perKm } = data[id]!;
          return { id, value: c.total, part: c.sideTrack + c.junctions, text: money(c.total), tip: <><b>{STORY[id].name}</b><span>Main track {money(c.mainTrack)}</span><span>Side track {money(c.sideTrack)}</span><span>Junctions {money(c.junctions)}</span><span>Stations {money(c.stations)}</span><span>Vehicles {money(c.vehicles)}</span><span>{money(perKm)} per km of line</span></> };
        })} />
        <Bars title="Cost to run, per year" busy={busy} rows={ids.map((id) => {
          const { yearly: y, perTrip } = data[id]!;
          return { id, value: y.total, text: money(y.total), tip: <><b>{STORY[id].name}</b><span>Electricity {money(y.energy)}</span><span>Vehicle upkeep {money(y.vehicles)}</span><span>Track upkeep {money(y.track)}</span><span>Staff and stations {money(y.staff)}</span><span>{fare(perTrip)} a trip with building costs</span></> };
        })} />
        <Bars title="Energy, per person per km" busy={busy} rows={ids.map((id) => {
          const c = data[id]!;
          return { id, value: c.kWhPerPersonKm, text: watts(c.kWhPerPersonKm), tip: <><b>{STORY[id].name}</b><span>{watts(c.kWhPerPersonKm)} per person per km</span><span>{c.gwhPerYear.toFixed(1)} GWh a year</span></> };
        })} />
      </div>
    </>
  );
}

function Table({ now, cost, scale }: { now: Results['sketch']; cost: Record<Scale, CostMap>; scale: Scale }) {
  const ids = DESIGN_IDS.filter((id) => now[id]);
  const rows: [string, (id: DesignId) => string][] = [
    ['Average trip', (id) => clock(now[id]!.hour.trip.mean)],
    ['Median trip', (id) => clock(now[id]!.hour.trip.p50)],
    ['Quickest 10% (P10)', (id) => clock(now[id]!.hour.trip.p10)],
    ['Slowest 10% (P90)', (id) => clock(now[id]!.hour.trip.p90)],
    ['Average wait before moving', (id) => clock(now[id]!.hour.wait)],
    ['Time aboard to the next station', (id) => clock(now[id]!.hour.nextStop)],
    ['Missed a stop or doubled back', (id) => share(now[id]!.hour.detours)],
    ['Still travelling an hour later', (id) => count(now[id]!.hour.stuck)],
    ['Capacity, riders an hour', (id) => (now[id]!.capacity ? count(now[id]!.capacity!.perHour) : '…')],
    ...(['city', 'sketch'] as const).flatMap((sc): [string, (id: DesignId) => string][] => {
      const get = (f: (c: NonNullable<CostMap[DesignId]>) => string) => (id: DesignId) => (cost[sc][id] ? f(cost[sc][id]!) : '…');
      return [
        [`${SIZE[sc]}: build`, get((c) => money(c.capital.total))],
        [`${SIZE[sc]}: of which side track, junctions`, get((c) => money(c.capital.sideTrack + c.capital.junctions))],
        [`${SIZE[sc]}: run, per year`, get((c) => money(c.yearly.total))],
        [`${SIZE[sc]}: of which electricity`, get((c) => money(c.yearly.energy))],
        [`${SIZE[sc]}: energy per person per km`, get((c) => watts(c.kWhPerPersonKm))],
        [`${SIZE[sc]}: cost per trip, all in`, get((c) => fare(c.perTrip))],
      ];
    }),
  ];
  return (
    <details className="numbers">
      <summary>All the numbers</summary>
      <p>Trip times and capacity are for the {SIZE[scale].toLowerCase()}, now showing above.</p>
      <div className="scroll">
        <table>
          <thead><tr><th scope="col" />{ids.map((id) => <th scope="col" key={id}>{STORY[id].name}</th>)}</tr></thead>
          <tbody>{rows.map(([name, f]) => <tr key={name}><th scope="row">{name}</th>{ids.map((id) => <td key={id}>{f(id)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}
