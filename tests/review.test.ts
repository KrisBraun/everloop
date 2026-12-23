import { describe, expect, it } from 'vitest';
import { Live } from '../src/live';
import { capacity, tryLoad } from '../src/sim/capacity';
import { costs } from '../src/sim/costs';
import { Engine } from '../src/sim/engine';
import { Meter } from '../src/sim/meter';
import { runPos, runTime } from '../src/sim/motion';
import { defaultParams, type Params } from '../src/sim/params';
import { standardHour } from '../src/sim/standardHour';
import { DESIGN_IDS } from '../src/sim/types';

const tweak = (f: (p: Params) => void, scale: 'sketch' | 'city' = 'sketch') => {
  const p = defaultParams(scale);
  f(p);
  return p;
};
const hourly = (id: (typeof DESIGN_IDS)[number], p: Params) => {
  const e = new Engine(id, p);
  e.advanceTo(3600);
  const n = e.finished.length;
  e.advanceTo(7200);
  return e.finished.length - n;
};

describe('overload', () => {
  it.each(DESIGN_IDS)('%s keeps delivering when swamped, instead of seizing up', (id) => {
    expect(hourly(id, tweak((p) => (p.crowd.perHour = 24000)))).toBeGreaterThan(9000);
  });
  it('the slip train copes with a one-way loop as well as the others', () => {
    const p = tweak((q) => (q.world.twoWay = false));
    expect(hourly('slip', p)).toBeGreaterThan(hourly('subway', p));
  });
});

describe('long lines', () => {
  it.each(['subway', 'skip', 'collector'] as const)('%s: filling up is not mistaken for overload', (id) => {
    const p = tweak((q) => Object.assign(q.world, { stations: 20, spacing: 2500 }));
    expect(tryLoad(id, p, 1500).copes).toBe(true);
  });
  it('capacity on a long one-way line is not zero', () => {
    const p = tweak((q) => Object.assign(q.world, { stations: 20, twoWay: false }));
    expect(capacity('subway', p).perHour).toBeGreaterThan(1000);
  });
});

describe('settings at the edge', () => {
  it('runs every design on a loop too short for the asked docking time', () => {
    const live = new Live();
    live.restart(tweak((p) => {
      Object.assign(p.world, { stations: 6, spacing: 500, accel: 2 });
      Object.assign(p.collector, { speed: 35, minDock: 60 });
    }));
    for (let i = 0; i < 500 && !live.ready; i++) live.advance(0, 100);
    expect(live.ready).toBe(true);
    expect(live.failed.size).toBe(0);
    expect(live.engines.size).toBe(DESIGN_IDS.length);
  });
  it('gives no false numbers when nobody travels', () => {
    const p = tweak((q) => (q.crowd.perHour = 0));
    const h = standardHour('subway', p);
    const c = costs('subway', p, h);
    expect([h.trip.n, c.perTrip, c.kWhPerPersonKm]).toEqual([0, NaN, NaN]);
  });
});

describe('fair accounting', () => {
  it('charges air resistance for the speed actually reached', () => {
    for (const [d, v] of [[1000, 20], [500, 35]]) {
      const a = 1.1;
      let byHand = 0;
      const h = 0.01;
      for (let t = 0; t < runTime(d, v, a); t += h) {
        const u = (runPos(d, v, a, t + h) - runPos(d, v, a, t)) / h;
        byHand += (0.6 * 10 * u * u * u * h) / 0.85;
      }
      const m = new Meter();
      m.hop(0, 10, v, a, d);
      expect(m.rolling / byHand).toBeCloseTo(1, 2);
    }
  });
  it('charges pods for the carriers that carry them', () => {
    const p = defaultParams();
    const h = standardHour('pods', p);
    expect(h.dockKm).toBeCloseTo(24 * 16 * 72, -2);
    const free = { ...p, prices: { ...p.prices, dockKm: 0 } };
    expect(costs('pods', p, h).yearly.vehicles).toBeGreaterThan(costs('pods', free, h).yearly.vehicles + 1);
  });
  it('city pods can carry about what the city subway can', () => {
    const p = defaultParams('city');
    expect(tryLoad('pods', p, 80000).copes).toBe(true);
  });
});
