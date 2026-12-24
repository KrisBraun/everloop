import { describe, expect, it } from 'vitest';
import { tryLoad } from '../src/sim/capacity';
import { Engine } from '../src/sim/engine';
import { defaultParams, type Params } from '../src/sim/params';
import { attempt, busiest, choose, firstPass, limitFor, type Option, plan, withSetup } from '../src/sim/search';
import type { HourResult } from '../src/sim/standardHour';
import { DESIGN_IDS } from '../src/sim/types';

const small = defaultParams('sketch');
const city = defaultParams('city');
const alter = (p: Params, f: (q: Params) => void) => { const q = structuredClone(p); f(q); return q; };

describe('the limit', () => {
  it('is 10 minutes on the small line and 33 at city size, and grows with the line', () => {
    expect([limitFor(small), limitFor(city)]).toEqual([10, 33]);
    expect(limitFor(alter(small, (p) => { p.world.stations = 20; }))).toBeGreaterThan(14);
    expect(limitFor(alter(small, (p) => { p.world.twoWay = false; }))).toBeGreaterThan(15);
  });
});

describe('the busiest stretch', () => {
  it('matches a hand count, and is busier near downtown', () => {
    expect(busiest(city)).toBeGreaterThan(5000);
    expect(busiest(city)).toBeLessThan(5500);
    expect(busiest(alter(city, (p) => { p.crowd.shape = 'rush'; }))).toBeGreaterThan(8000);
    expect(busiest(alter(city, (p) => { p.crowd.perHour = 0; }))).toBe(0);
  });
});

describe('setups to try', () => {
  it.each(DESIGN_IDS)('%s: all fit on the loop, and all differ', (id) => {
    const list = plan(id, small);
    expect(list.length).toBeGreaterThan(2); // skip-stop trains need long gaps, so few counts fit
    expect(new Set(list.map((r) => JSON.stringify(r.setup))).size).toBe(list.length);
    for (const r of list) expect(new Engine(id, withSetup(small, id, r.setup)).notices).toEqual([]);
  });
  it('gives every skipping pattern the same number of trains', () => {
    for (const r of plan('skip', small)) expect(r.setup.trains % 3).toBe(0);
  });
  it('uses the front-joining slip train’s own car setting', () => {
    const front = alter(small, (p) => { p.slip.front = true; });
    for (const r of plan('slip', front)) expect(r.setup).toHaveProperty('frontCars');
  });
});

/** Tries with made-up results: a year's cost is set by the number of cars, everything else being free. */
const priced = alter(small, (p) => { for (const k of Object.keys(p.prices)) (p.prices as any)[k] = 0; Object.assign(p.prices, { car: 1, interest: 0, years: 1 }); });
const made = (cost: number, minutes: number, copes = true): Option => ({
  setup: { trains: cost, cars: 1 }, copes,
  hour: copes ? ({ trip: { p90: minutes * 60 }, tripsPerHour: 1, passengerKm: 1, kWh: 0, carKm: 0, podKm: 0, dockKm: 0, fleet: { cars: cost, pods: 0, docks: 0, berths: 0, coreTrains: 0 }, tracks: { main: 0, side: 0, junctions: 0 } } as unknown as HourResult) : null,
});
const pick = (options: Option[], limit = 10, extra = 0) => {
  const c = choose('subway', priced, options, limit, extra)!;
  return { state: c.state, costs: c.steps.map((s) => Math.round(s.cost)), start: Math.round(c.steps[c.start]?.cost), at: Math.round(c.steps[c.at]?.cost) };
};

describe('choosing', () => {
  const menu = [made(100, 14), made(110, 9), made(120, 8.95), made(130, 8), made(160, 7), made(90, 30, false)];
  it('starts with the cheapest that meets the limit, and drops steps that buy under 1%', () => {
    expect(pick(menu)).toEqual({ state: 'ok', costs: [100, 110, 130, 160], start: 110, at: 110 });
  });
  it('spends a percentage above or below the start on the best it can get', () => {
    expect(pick(menu, 10, 20).at).toBe(130);
    expect(pick(menu, 10, 17).at).toBe(110);
    expect(pick(menu, 10, 500).at).toBe(160);
    expect(pick(menu, 10, -9).at).toBe(100);
    expect(pick(menu, 10, -90).at).toBe(100);
  });
  it('keeps the start even when a cheaper setup is almost as quick', () => {
    expect(pick([made(100, 10.05), made(110, 9.98), made(130, 8)])).toMatchObject({ start: 110, costs: [110, 130] });
  });
  it('uses the quickest when none meets the limit', () => {
    expect(pick(menu, 5)).toMatchObject({ state: 'missed', start: 160, at: 160 });
  });
  it('says so when nothing can carry the riders', () => {
    const c = choose('subway', priced, [made(90, 0, false), made(95, 0, false)], 10, 0)!;
    expect(c).toMatchObject({ state: 'overloaded', steps: [] });
    expect(c.fallback).toEqual({ trains: 95, cars: 1 });
    expect(choose('subway', priced, [], 10, 0)).toBeNull();
  });
  it('takes the cheapest when nobody is travelling', () => {
    expect(pick([made(100, NaN), made(110, NaN)])).toMatchObject({ state: 'ok', start: 100, costs: [100] });
  });
});

describe('on the small line', () => {
  it.each(DESIGN_IDS)('%s starts with a setup that copes with 10%% more riders, as cheaply as it can', (id) => {
    const rungs = plan(id, small);
    const options = rungs.map((r) => attempt(id, small, r));
    const c = choose(id, small, options, limitFor(small), 0)!;
    const s = c.steps[c.start];
    expect(tryLoad(id, withSetup(small, id, s.option.setup), 6600).copes).toBe(true);
    // The page shows the first pass while the rest are still being tried, so the two should agree.
    if (c.state === 'ok') {
      expect(s.p90).toBeLessThanOrEqual(600);
      expect(firstPass(id, small, rungs, options, limitFor(small))).toEqual({ option: s.option });
    }
    for (let i = 1; i < c.steps.length; i++) {
      expect(c.steps[i].cost).toBeGreaterThan(c.steps[i - 1].cost);
      expect(c.steps[i].p90).toBeLessThanOrEqual(c.steps[i - 1].p90 * 0.99);
    }
  });
});
