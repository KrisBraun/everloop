import { Engine } from './engine';
import type { Params } from './params';
import { warmup } from './standardHour';
import { spread } from './stats';
import type { DesignId } from './types';

export interface LoadPoint { perHour: number; median: number; copes: boolean }
export interface CapacityResult { points: LoadPoint[]; perHour: number; atLeast: boolean }

/** Runs one demand level and asks whether the number of people in the system settles down. */
export function tryLoad(id: DesignId, p: Params, perHour: number): LoadPoint {
  const e = new Engine(id, { ...p, crowd: { ...p.crowd, perHour } });
  const inside = () => e.spawned - e.finished.length;
  // Longer lines take longer to fill up, which mustn't be mistaken for crowds growing.
  const start = warmup(p) * 1.25;
  const length = Math.max(2400, start);
  e.advanceTo(start);
  const [n0, s0] = [inside(), e.spawned];
  e.advanceTo(start + length);
  const growth = (inside() - n0) / Math.max(1, e.spawned - s0);
  // Leave out late arrivals, who haven't had a fair chance to finish.
  const people = [...e.finished, ...e.queues.flat(2), ...e.vehicles().flatMap((v) => v.car?.people() ?? [])].filter((r) => r.t0 >= start && r.t0 < start + length * 0.625);
  return { perHour, median: spread(people.map((r) => (r.tEnd || e.t) - r.t0)).p50, copes: growth < 0.05 };
}

/** Multiples of ordinary demand to try. Long lines are slow to simulate, so they skip steps that wouldn't change the answer. */
export const LADDER = { full: [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8], long: [0.5, 1, 2, 3, 4, 6, 8], limitOnly: [1, 2, 3, 4, 6, 8] };

/** Raises demand until crowds keep growing, then narrows down where that starts. */
export function capacity(id: DesignId, p: Params, onPoint: (r: CapacityResult) => void = () => {}, ladder = p.scale === 'city' ? LADDER.long : LADDER.full): CapacityResult {
  const base = p.scale === 'city' ? 40000 : 6000;
  const points: LoadPoint[] = [];
  let good = 0;
  let bad = Infinity;
  const run = (perHour: number) => {
    const pt = tryLoad(id, p, Math.round(perHour / 100) * 100);
    points.push(pt);
    points.sort((a, b) => a.perHour - b.perHour);
    if (pt.copes) good = Math.max(good, pt.perHour);
    else bad = Math.min(bad, pt.perHour);
    onPoint({ points: [...points], perHour: good, atLeast: bad === Infinity });
  };
  for (const k of ladder) {
    run(base * k);
    if (bad < Infinity) break;
  }
  for (let i = 0; i < 3 && bad < Infinity; i++) run((good + bad) / 2);
  return { points, perHour: good, atLeast: bad === Infinity };
}
