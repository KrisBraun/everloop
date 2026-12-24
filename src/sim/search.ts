import { tryLoad } from './capacity';
import { costs } from './costs';
import { Engine } from './engine';
import { mod, runTime } from './motion';
import { defaultParams, FIELDS, type Params, PHYSICAL } from './params';
import { type HourResult, standardHour } from './standardHour';
import type { DesignId } from './types';

/** Finds sensible numbers of vehicles for a line and its riders. Speed, sizes and widths are left as they are. */
export type Setup = Record<string, number>;
export const CHOSEN: Record<DesignId, readonly string[]> = {
  subway: ['trains', 'cars'], skip: ['trains', 'cars'], collector: ['trains', 'cars'],
  slip: ['trains', 'cars', 'frontCars'], sleeve: ['trains', 'cars'], pods: ['carriers', 'berths', 'fleet'],
};

/** Setups to try, with what is known before anyone is simulated: vehicles, track and distance run. */
export interface Rung { setup: Setup; idle: HourResult; /** Far too small even at its longest, so not worth simulating. */ hopeless: boolean }
/** One setup that has been tried. */
export interface Option { setup: Setup; copes: boolean; hour: HourResult | null }
export interface Step { option: Option; cost: number; p90: number }
export interface Choice {
  /** From cheapest to quickest. Empty if nothing copes. */
  steps: Step[];
  start: number;
  at: number;
  state: 'ok' | 'missed' | 'overloaded';
  /** The biggest setup tried, for when nothing copes. */
  fallback: Setup;
}

/** Right at the limit trips get slow, so a setup has to manage 10% more than today's riders. */
export const SPARE = 1.1;
/** A step has to cut the slowest trips by at least this share. */
const WORTH = 0.01;
const HEADWAYS = [360, 240, 180, 120, 90, 60];
/** For pods: how many carriers, compared with the fewest that have docks enough. */
const CARRIERS = [1, 1.25, 1.6, 2, 2.5, 3];
const MOST_CARS = 8;

export const withSetup = (p: Params, id: DesignId, setup: Setup): Params => ({ ...p, [id]: { ...p[id], ...setup } });

/** Minutes: 90% of the longest trip on an ordinary subway along this line, plus 2 minutes of waiting. */
export function limitFor(p: Params): number {
  const { stations, spacing, accel, twoWay } = p.world;
  const farthest = twoWay ? stations / 2 : stations - 1;
  return Math.round((0.9 * farthest * (runTime(spacing, p.subway.speed, accel) + p.subway.dwell)) / 60 + 2);
}

/** People an hour past the busiest point of the line, one way, if everyone goes the short way round. */
export function busiest(p: Params): number {
  const S = p.world.stations;
  const down = new Set([p.crowd.downtownA % S, p.crowd.downtownB % S]);
  const share = p.crowd.shape === 'rush' ? p.crowd.rushShare / 100 : 0;
  const flow = [new Array(S).fill(0), new Array(S).fill(0)];
  for (let o = 0; o < S; o++) {
    const targets = [...down].filter((d) => d !== o).length;
    for (let d = 0; d < S; d++) {
      if (d === o) continue;
      const people = (p.crowd.perHour / S) * ((1 - share) / (S - 1) + (down.has(d) ? share / targets : 0));
      const ahead = mod(d - o, S);
      const forward = !p.world.twoWay || ahead < S / 2 ? 1 : ahead > S / 2 ? 0 : 0.5;
      for (let i = 0; i < ahead; i++) flow[0][(o + i) % S] += people * forward;
      for (let i = 0; i < S - ahead; i++) flow[1][(d + i) % S] += people * (1 - forward);
    }
  }
  return Math.max(...flow[0], ...flow[1]);
}

const quiet = (id: DesignId, p: Params, setup: Setup) => {
  const q = withSetup(p, id, setup);
  return new Engine(id, { ...q, crowd: { ...q.crowd, perHour: 0 } });
};

function idle(e: Engine, p: Params, cars: number): HourResult {
  const { fleet, tracks } = e;
  const km = (e.frequency * e.L * e.lanes.length) / 1000;
  const carKm = km * cars;
  const none = NaN;
  return {
    trip: { n: 0, mean: none, p10: none, p50: none, p90: none }, wait: none, ride: none, nextStop: none, detours: 0, stuck: 0, byHops: [],
    tripsPerHour: p.crowd.perHour, kWh: fleet.cars * PHYSICAL[p.scale].carKW + 1.5 * carKm, kWhParts: { starting: 0, rolling: 0, hotel: 0 },
    passengerKm: 0, carKm, podKm: 0, dockKm: fleet.docks ? km * p.pods.docks : 0, fleet, tracks,
  };
}

/** One setup for each frequency worth trying, with the shortest trains that might hold everybody. */
export function plan(id: DesignId, p: Params): Rung[] {
  const flow = busiest(p) * SPARE * 0.95;
  return id === 'pods' ? podPlan(p, flow) : trainPlan(id, p, flow);
}

function trainPlan(id: Exclude<DesignId, 'pods'>, p: Params, flow: number): Rung[] {
  const key = id === 'slip' && p.slip.front ? 'frontCars' : 'cars';
  const least = FIELDS[id].find((f) => f.key === key)!.min;
  const group = id === 'skip' ? p.skip.skipOneIn : 1;
  const running = (e: Engine) => e.fleet.coreTrains / e.lanes.length;
  const probe = quiet(id, p, { trains: group, [key]: least });
  const lap = (3600 * running(probe)) / probe.frequency;
  const out = new Map<number, Rung>();
  for (const headway of HEADWAYS) {
    let trains = Math.min(100, Math.max(1, Math.round(lap / headway / group)) * group);
    // Longer trains may leave room for fewer of them, which then have to be longer still.
    for (let i = 0; i < 5; i++) {
      const need = flow / ((3600 * trains) / lap) / p[id].carCap;
      const cars = Math.min(MOST_CARS, Math.max(least, Math.ceil(need)));
      const e = quiet(id, p, { trains, [key]: cars });
      const fit = running(e);
      if (fit >= trains) {
        // Station cars carry some through riders too, so allow for more than the main cars hold.
        if (!out.has(trains)) out.set(trains, { setup: { trains, [key]: cars }, idle: idle(e, p, cars), hopeless: need > MOST_CARS + 1.5 });
        break;
      }
      trains = fit;
    }
  }
  return [...out.values()];
}

function podPlan(p: Params, flow: number): Rung[] {
  const base = defaultParams(p.scale);
  const { group2, group3, group4 } = p.crowd;
  const party = 1 + (group2 + 2 * group3 + 3 * group4) / Math.max(100, group2 + group3 + group4);
  const length = (q: Params) => (q.world.stations * q.world.spacing) / q.pods.speed;
  const riders = p.crowd.perHour / base.crowd.perHour;
  const S = p.world.stations;
  // As many pods and berths for each rider, and each minute of travel, as in the standard case.
  const fleet = within('fleet', Math.max(4 * S, (base.pods.fleet * riders * length(p)) / length(base)));
  const berths = within('berths', Math.max(4, (base.pods.berths * riders * base.world.stations) / S));
  const each = quiet('pods', p, { carriers: 1, fleet: 4 * S, berths: 4 }).frequency; // carriers an hour, for each one running
  const need = flow / party / (p.pods.docks * each);
  const out = new Map<number, Rung>();
  for (const k of CARRIERS) {
    const asked = within('carriers', Math.max(1, Math.ceil(need * k)));
    const e = quiet('pods', p, { carriers: asked, fleet, berths });
    const carriers = e.fleet.docks / e.lanes.length / p.pods.docks;
    if (out.has(carriers)) continue;
    const setup = { carriers, fleet, berths };
    out.set(carriers, { setup, idle: idle(e, p, 0), hopeless: need > carriers * 1.3 });
  }
  return [...out.values()];
}

/** Rounds to a slider setting and keeps it in range. */
function within(key: string, v: number): number {
  const f = FIELDS.pods.find((x) => x.key === key)!;
  return Math.min(f.max, Math.max(f.min, Math.ceil(v / f.step) * f.step));
}

/** Tries a setup, with longer trains (or more pods) if it can't carry everyone. */
export function attempt(id: DesignId, p: Params, rung: Rung): Option {
  if (rung.hopeless) return { setup: rung.setup, copes: false, hour: null };
  const copes = (setup: Setup) => {
    const q = withSetup(p, id, setup);
    const e = quiet(id, p, setup);
    // Longer trains can stop the same number from fitting.
    const fits = id === 'pods' || e.fleet.coreTrains / e.lanes.length >= setup.trains;
    return fits && tryLoad(id, q, Math.round(p.crowd.perHour * SPARE)).copes;
  };
  const done = (setup: Setup): Option => ({ setup, copes: true, hour: standardHour(id, withSetup(p, id, setup)) });
  if (copes(rung.setup)) return done(rung.setup);
  if (id === 'pods') {
    let last = rung.setup;
    for (const k of [1.5, 2]) {
      last = { ...rung.setup, fleet: within('fleet', rung.setup.fleet * k), berths: within('berths', rung.setup.berths * k) };
      if (copes(last)) return done(last);
    }
    return { setup: last, copes: false, hour: null };
  }
  const key = 'frontCars' in rung.setup ? 'frontCars' : 'cars';
  const at = (n: number) => ({ ...rung.setup, [key]: n });
  // If the longest trains can't do it, no length can, so find that out first.
  let bad = rung.setup[key];
  let good = MOST_CARS;
  if (bad >= good || !copes(at(good))) return { setup: at(good), copes: false, hour: null };
  while (good - bad > 1) {
    // One more car is usually enough, so start low.
    const mid = bad === rung.setup[key] ? bad + 1 : Math.floor((good + bad) / 2);
    if (copes(at(mid))) good = mid;
    else bad = mid;
  }
  return done(at(good));
}

/** With nobody travelling there is no slowest trip, and so nothing to miss. */
const p90Of = (o: Option) => (Number.isFinite(o.hour!.trip.p90) ? o.hour!.trip.p90 : 0);
const priceOf = (id: DesignId, p: Params, o: Option) => costs(id, withSetup(p, id, o.setup), o.hour!).allIn;

/** Everything the answers depend on. Prices only affect the choice among them, so they aren't here. */
export const searchKey = (id: DesignId, p: Params) =>
  JSON.stringify([p.scale, p.seed, p.world, p.crowd, Object.fromEntries(Object.entries(p[id]).filter(([k]) => !CHOSEN[id].includes(k)))]);

/** Rungs from cheapest to dearest, as far as can be told without simulating them. */
export const byRoughCost = (id: DesignId, p: Params, rungs: Rung[]) =>
  rungs.map((r, i) => ({ i, cost: costs(id, withSetup(p, id, r.setup), r.idle).allIn })).sort((a, b) => a.cost - b.cost).map((x) => x.i);

/**
 * The starting point, before everything has been tried: goes up from the cheapest and stops at the first that
 * passes. Says which rung to try next if it can't tell yet, and null if none passes.
 */
export function firstPass(id: DesignId, p: Params, rungs: Rung[], options: (Option | undefined)[], limit: number): { option: Option } | { next: number } | null {
  for (const i of byRoughCost(id, p, rungs)) {
    const o = options[i];
    if (!o) return { next: i };
    if (o.copes && p90Of(o) <= limit * 60) return { option: o };
  }
  return null;
}

/** Sorts out what was tried: the steps worth offering, where to start, and where a budget `extra` % above that leads. */
export function choose(id: DesignId, p: Params, options: Option[], limit: number, extra: number): Choice | null {
  if (!options.length) return null;
  const fallback = options[options.length - 1].setup;
  const all = options.filter((o) => o.copes).map((option) => ({ option, cost: priceOf(id, p, option), p90: p90Of(option) })).sort((a, b) => a.cost - b.cost || a.p90 - b.p90);
  if (!all.length) return { steps: [], start: 0, at: 0, state: 'overloaded', fallback };
  const passed = all.find((s) => s.p90 <= limit * 60);
  const first = passed ?? all.reduce((a, b) => (b.p90 < a.p90 ? b : a));
  const steps = [first];
  for (const s of all) if (s.cost > first.cost && s.p90 <= steps[steps.length - 1].p90 * (1 - WORTH) && s.p90 > 0) steps.push(s);
  for (const s of [...all].reverse()) if (s.cost < first.cost && s.p90 * (1 - WORTH) >= steps[0].p90 && s.p90 > 0 && unbeaten(all, s)) steps.unshift(s);
  const start = steps.indexOf(first);
  const budget = first.cost * (1 + extra / 100) * (1 + 1e-9);
  let at = 0;
  steps.forEach((s, i) => { if (s.cost <= budget) at = i; });
  return { steps, start, at: extra ? at : start, state: passed ? 'ok' : 'missed', fallback };
}
/** Whether nothing cheaper is as quick. */
const unbeaten = (all: Step[], s: Step) => !all.some((x) => x.cost < s.cost && x.p90 <= s.p90);

/** The percentage to remember so that `choose` lands on this step. */
export const extraFor = (c: Choice, i: number) => (i === c.start ? 0 : Math.ceil((c.steps[i].cost / c.steps[c.start].cost - 1) * 1000) / 10);
