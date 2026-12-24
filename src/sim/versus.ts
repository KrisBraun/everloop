import { capacity, LADDER } from './capacity';
import { costs } from './costs';
import { Engine } from './engine';
import type { Params } from './params';
import { type HourResult, standardHour } from './standardHour';

/** The two rear-joining designs, compared at different train frequencies. */
export const RIVALS = ['slip', 'sleeve'] as const;
export type Rival = (typeof RIVALS)[number];
/** Train counts worth trying. A longer lap needs more trains to come as often, so the counts grow with it. */
export function trainCounts(id: Rival, p: Params): number[] {
  const lap = (p.world.stations * p.world.spacing) / p[id].speed;
  return [...new Set([2, 3, 4, 5, 6, 8, 10, 12].map((n) => Math.round(n * Math.max(1, lap / 600))))];
}

export interface Option { trains: number; cars: number; headway: number; hour: HourResult; capacity: number; atLeast: boolean }

/** The same line with a different number of trains. Trains get shorter as they get more frequent, so total seats don't fall. */
export function withTrains(p: Params, id: Rival, trains: number): Params {
  const q = p[id];
  const cars = Math.max(1, Math.ceil((q.cars * q.trains) / trains));
  return { ...p, slip: { ...p.slip, front: false }, [id]: { ...q, ...(id === 'slip' ? { front: false } : {}), trains, cars: Math.min(8, cars) } };
}

/** Null if that many trains don't fit on the loop. */
export function option(id: Rival, p: Params, trains: number): Option | null {
  const q = withTrains(p, id, trains);
  const e = new Engine(id, { ...q, crowd: { ...q.crowd, perHour: 0 } });
  if (e.fleet.coreTrains / e.lanes.length !== trains) return null;
  const cap = capacity(id, q, undefined, p.scale === 'city' ? LADDER.limitOnly : LADDER.full);
  return { trains, cars: q[id].cars, headway: 3600 / e.frequency, hour: standardHour(id, q), capacity: cap.perHour, atLeast: cap.atLeast };
}

export const costOf = (id: Rival, p: Params, o: Option) => costs(id, withTrains(p, id, o.trains), o.hour);

/** Right at the limit trips get slow, so an option only counts if it could carry 10% more. */
export const copes = (p: Params, o: Option) => o.capacity >= p.crowd.perHour * 1.1;

/** The cheapest number of trains that carries everyone, counting both building and running costs. */
export function cheapest(id: Rival, p: Params, options: Option[]): Option | null {
  const enough = options.filter((o) => copes(p, o));
  return enough.length ? enough.reduce((a, b) => (costOf(id, p, b).allIn < costOf(id, p, a).allIn ? b : a)) : null;
}
