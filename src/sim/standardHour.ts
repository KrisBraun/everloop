import type { Fleet, Tracks } from './designs/design';
import { Engine } from './engine';
import { mod } from './motion';
import type { Params } from './params';
import { type Spread, spread } from './stats';
import type { DesignId, Rider } from './types';

export interface Burst { station: number; people: number }

export interface HourResult {
  trip: Spread;
  /** Average seconds on platforms, and moving or boarding. */
  wait: number;
  ride: number;
  /** Median time aboard for people going to the next station along. */
  nextStop: number;
  detours: number; // share of riders
  stuck: number; // people still travelling when we stopped watching
  /** Median trip time by number of stations travelled (index 0 = one station). */
  byHops: number[];
  tripsPerHour: number;
  kWh: number;
  kWhParts: { starting: number; rolling: number; hotel: number };
  passengerKm: number;
  carKm: number;
  podKm: number;
  fleet: Fleet;
  tracks: Tracks;
}

export const WARM = 1200;
const WINDOW = 3600;
const TAIL = 3600;

/** Shortest way round, whatever route the rider actually took. */
export const shortestHops = (r: Rider, S: number, twoWay: boolean) => {
  const d = mod(r.dest - r.origin, S);
  return twoWay ? Math.min(d, S - d) : d;
};

/** Follows everyone who arrives in one hour, after a 20-minute warm-up. */
export function standardHour(id: DesignId, p: Params, burst: Burst | null = null): HourResult {
  const e = new Engine(id, p);
  e.advanceTo(WARM);
  const m = e.meter;
  const before = { ...m };
  if (burst) e.addBurst(burst.station, burst.people, WARM + 600);
  e.advanceTo(WARM + WINDOW);
  const used = {
    starting: (m.starting - before.starting) / 3.6e6, rolling: (m.rolling - before.rolling) / 3.6e6, hotel: (m.hotel - before.hotel) / 3.6e6,
  };
  const carKm = m.carKm - before.carKm;
  const podKm = m.podKm - before.podKm;

  const inWindow = (r: Rider) => r.t0 >= WARM && r.t0 < WARM + WINDOW && !r.vip;
  const inside = () => [...e.queues.flat(2), ...e.vehicles().flatMap((v) => v.car?.people() ?? [])].filter(inWindow);
  while (e.t < WARM + WINDOW + TAIL && inside().length) e.advanceTo(e.t + 60);

  const done = e.finished.filter(inWindow);
  const left = inside();
  const delivered = e.finished.filter((r) => r.tEnd >= WARM && r.tEnd < WARM + WINDOW);
  const { twoWay, spacing } = p.world;
  const waits = done.reduce((s, r) => s + r.wait, 0) + left.reduce((s, r) => s + r.wait + (r.since < Infinity ? e.t - r.since : 0), 0);
  const trip = spread([...done.map((r) => r.tEnd - r.t0), ...left.map((r) => e.t - r.t0)]);
  const wait = waits / trip.n;
  const hops = e.S - 1;
  const groups: number[][] = Array.from({ length: twoWay ? Math.floor(e.S / 2) : hops }, () => []);
  for (const r of done) groups[shortestHops(r, e.S, twoWay) - 1].push(r.tEnd - r.t0);
  const next = done.filter((r) => shortestHops(r, e.S, twoWay) === 1).map((r) => r.tEnd - r.t0 - r.wait);
  return {
    trip, wait, ride: trip.mean - wait, nextStop: spread(next).p50,
    detours: [...done, ...left].filter((r) => r.detour).length / trip.n,
    stuck: left.length,
    byHops: groups.map((g) => spread(g).p50),
    tripsPerHour: delivered.length,
    kWh: used.starting + used.rolling + used.hotel, kWhParts: used,
    passengerKm: (delivered.reduce((s, r) => s + shortestHops(r, e.S, twoWay), 0) * spacing) / 1000,
    carKm, podKm, fleet: e.fleet, tracks: e.tracks,
  };
}
