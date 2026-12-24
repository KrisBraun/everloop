import { describe, expect, it } from 'vitest';
import { tryLoad } from '../src/sim/capacity';
import { costs } from '../src/sim/costs';
import { Engine } from '../src/sim/engine';
import { defaultParams } from '../src/sim/params';
import { standardHour, warmup } from '../src/sim/standardHour';
import { spread } from '../src/sim/stats';
import { DESIGN_IDS } from '../src/sim/types';

const WARM = warmup(defaultParams());
const hours = Object.fromEntries(DESIGN_IDS.map((id) => [id, standardHour(id, defaultParams())]));

describe('statistics', () => {
  it('computes percentiles', () => {
    expect(spread([5, 1, 3, 2, 4])).toEqual({ n: 5, mean: 3, p10: 1.4, p50: 3, p90: 4.6 });
  });
  it.each(DESIGN_IDS)('%s: the animation and the charts tell the same story', (id) => {
    const live = new Engine(id, defaultParams());
    // Uneven steps, as in a browser.
    for (let t = 0; t < 9000; t += 7.3) live.advanceTo(t);
    const same = live.finished.filter((r) => r.t0 >= WARM && r.t0 < WARM + 3600).map((r) => r.tEnd - r.t0);
    expect(spread(same)).toEqual(hours[id].trip);
  });
  it('matches the hand calculation for the subway', () => {
    // 3.27 stops on average: half a headway, 3.27 runs, 2.27 stops on the way.
    const byHand = 93 + 3.27 * 50 + 18.2 + 2.27 * 43.2;
    expect(hours.subway.trip.mean / byHand).toBeGreaterThan(0.95);
    expect(hours.subway.trip.mean / byHand).toBeLessThan(1.05);
  });
  it('gives no head start for a one-stop trip: every design covers it in about 70 s', () => {
    for (const id of DESIGN_IDS) expect(Math.abs(hours[id].nextStop - 73)).toBeLessThan(8);
  });
  it('counts a stadium crowd', () => {
    const h = standardHour('subway', defaultParams(), { station: 6, people: 300 });
    expect(h.trip.n).toBe(hours.subway.trip.n + 300);
    expect(h.trip.p90).toBeGreaterThan(hours.subway.trip.p90);
  });
});

describe('costs', () => {
  const p = defaultParams('city');
  const h = standardHour('subway', p);
  it('puts a city subway in the real-world range', () => {
    const c = costs('subway', p, h);
    expect(c.perKm).toBeGreaterThan(150);
    expect(c.perKm).toBeLessThan(350);
    const traction = (h.kWhParts.starting + h.kWhParts.rolling) / h.carKm;
    // Low, as trains reach only 54 km/h; lights and air conditioning are counted separately.
    expect(traction).toBeGreaterThan(1.2);
    expect(traction).toBeLessThan(5);
  });
  it('charges collectors for side track all the way round, and slip trains for less', () => {
    expect(costs('collector', defaultParams(), hours.collector).sideTrackShare).toBe(1);
    expect(costs('slip', defaultParams(), hours.slip).sideTrackShare).toBeCloseTo(0.39, 1);
    expect(costs('subway', defaultParams(), hours.subway).sideTrackShare).toBe(0);
  });
  it('halves the track for a one-way loop', () => {
    const one = defaultParams();
    one.world.twoWay = false;
    expect(costs('slip', one, standardHour('slip', one)).capital.mainTrack * 2).toBeCloseTo(costs('slip', defaultParams(), hours.slip).capital.mainTrack);
  });
});

describe('capacity', () => {
  it.each(DESIGN_IDS)('%s: the crowding chart agrees with the main chart at normal demand', (id) => {
    expect(Math.abs(tryLoad(id, defaultParams(), 6000).median / hours[id].trip.p50 - 1)).toBeLessThan(0.05);
  });
  it('finds the subway full between 10,000 and 13,000 riders an hour, and later with bigger cars', () => {
    const p = defaultParams();
    expect(tryLoad('subway', p, 10000).copes).toBe(true);
    expect(tryLoad('subway', p, 13000).copes).toBe(false);
    p.subway.carCap = 80;
    expect(tryLoad('subway', p, 13000).copes).toBe(true);
  });
});
