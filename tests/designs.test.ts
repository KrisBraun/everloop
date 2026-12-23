import { describe, expect, it } from 'vitest';
import { Collector } from '../src/sim/designs/collector';
import { Trains } from '../src/sim/designs/trains';
import { Engine } from '../src/sim/engine';
import { mod } from '../src/sim/motion';
import { defaultParams, type Params } from '../src/sim/params';
import { DESIGN_IDS, type DesignId } from '../src/sim/types';

const design = (e: Engine) => (e as any).design;
const tweak = (f: (p: Params) => void, scale: 'sketch' | 'city' = 'sketch') => {
  const p = defaultParams(scale);
  f(p);
  return p;
};
const everyone = (e: Engine) => [
  ...e.finished,
  ...e.queues.flat(2),
  ...e.vehicles().flatMap((v) => v.car?.people() ?? []),
];
const check = (e: Engine) => {
  const all = everyone(e);
  expect(all.length).toBe(e.spawned);
  expect(new Set(all).size).toBe(e.spawned);
  for (const v of e.vehicles()) if (v.car) expect(v.car.people().length).toBe(v.car.n);
};

describe.each(DESIGN_IDS)('%s', (id: DesignId) => {
  it('never loses, duplicates or overfills, even when swamped', () => {
    const e = new Engine(id, tweak((p) => (p.crowd.perHour = 15000)));
    e.addBurst(4, 300, 300);
    for (let t = 60; t <= 2400; t += 60) {
      e.advanceTo(t);
      check(e);
    }
  });
  it('gives the same result twice', () => {
    const run = () => {
      const e = new Engine(id, defaultParams());
      e.advanceTo(1800);
      return e.finished.map((r) => [r.id, r.tEnd]);
    };
    expect(run()).toEqual(run());
  });
  it('gets everyone home at default demand', () => {
    const e = new Engine(id, defaultParams());
    e.advanceTo(3600);
    const late = everyone(e).filter((r) => r.state !== 'done' && r.t0 < 2000);
    expect(late.length).toBeLessThanOrEqual(2);
    expect(e.finished.every((r) => r.station === r.dest && r.tEnd > r.t0)).toBe(true);
  });
  it.each([20, 28])('keeps vehicles within speed and acceleration limits at %d m/s', (v) => {
    const p = tweak((q) => (q[id].speed = v));
    const e = new Engine(id, p);
    e.advanceTo(600);
    const last = new Map<string, { s: number; u: number }>();
    const h = 0.5;
    for (let i = 0; i < 600; i++) {
      e.advanceTo(600 + i * h);
      for (const x of e.vehicles()) {
        const was = last.get(x.id);
        // Parked vehicles shuffle up a place; only moving ones have to obey the limits.
        if (!x.moving) { last.delete(x.id); continue; }
        const moved = was ? mod(x.s - was.s + 500, e.L) - 500 : NaN;
        const u = moved / h;
        if (was) {
          expect(u).toBeGreaterThanOrEqual(-1e-6);
          // Cars joining at the back run a little faster than the train to catch it.
          const closing = id === 'slip' || id === 'sleeve' ? p[id].dock : 0;
          expect(u).toBeLessThanOrEqual(v + closing + 1e-6);
          if (!Number.isNaN(was.u)) expect(Math.abs(u - was.u)).toBeLessThanOrEqual(1.1 * h + 1e-6);
        }
        last.set(x.id, { s: x.s, u });
      }
    }
  });
  it('survives awkward settings', () => {
    for (const [spacing, accel, speed, stations] of [[500, 0.6, 35, 6], [2500, 2, 10, 20], [500, 0.6, 35, 20], [1000, 1.1, 35, 7]])
      for (const twoWay of [true, false]) {
        const p = tweak((q) => {
          Object.assign(q.world, { spacing, accel, stations, twoWay });
          for (const d of DESIGN_IDS) q[d].speed = speed;
          for (const d of ['subway', 'skip', 'collector', 'slip', 'sleeve'] as const) Object.assign(q[d], { trains: 12, cars: 8 });
          q.collector.minDock = 60;
        });
        const e = new Engine(id, p);
        e.advanceTo(1500);
        check(e);
        expect(e.finished.length).toBeGreaterThan(0);
        for (const v of e.vehicles()) expect(Number.isFinite(v.s + v.side + v.ex)).toBe(true);
      }
  });
  it('runs empty', () => {
    const e = new Engine(id, tweak((p) => (p.crowd.perHour = 0)));
    e.advanceTo(600);
    expect(e.spawned).toBe(0);
  });
  it('carries travellers and ignores ones going nowhere', () => {
    const e = new Engine(id, defaultParams());
    e.advanceTo(300);
    e.addTraveller({ key: 'm', name: 'Mara', shape: 'star', origin: 1, dest: 5 });
    e.addTraveller({ key: 'x', name: 'X', shape: 'star', origin: 1, dest: 1 });
    e.advanceTo(2400);
    expect(e.travellers.map((r) => r.state)).toEqual(['done']);
  });
});

describe('subway', () => {
  it('laps in about 1,118 s', () => {
    expect((design(new Engine('subway', defaultParams())) as Trains).lap).toBeCloseTo(1118.2, 0);
  });
  it.each(['subway', 'skip'] as const)('%s trains never overlap', (id) => {
    const e = new Engine(id, tweak((p) => (p[id].trains = 24)));
    expect(e.notices.some((n) => n.kind === 'limit')).toBe(true);
    for (let t = 0; t < 1200; t += 5) {
      const fronts = e.vehicles(t).filter((v) => v.lane === 0 && v.id.endsWith('.0')).map((v) => mod(v.s, e.L)).sort((a, b) => a - b);
      fronts.forEach((s, i) => expect(mod((fronts[i + 1] ?? fronts[0] + e.L) - s, e.L)).toBeGreaterThan(24));
    }
  });
  it('skip-stop never needs a change of train', () => {
    const e = new Engine('skip', defaultParams());
    e.advanceTo(3600);
    expect(e.finished.some((r) => r.detour)).toBe(false);
  });
});

describe('collector', () => {
  it('docks about 32 s by default, and runs two stations ahead at 25 m/s', () => {
    const d = design(new Engine('collector', defaultParams())) as Collector;
    expect(d.reach).toBe(1);
    expect(d.dockTime).toBeCloseTo(31.8, 1);
    const fast = new Engine('collector', tweak((p) => (p.collector.speed = 25)));
    expect((design(fast) as Collector).reach).toBe(2);
    expect(fast.notices[0].kind).toBe('tight');
  });
});

describe('front-joining slip train', () => {
  const front = (f: (p: Params) => void = () => {}, scale: 'sketch' | 'city' = 'sketch') => tweak((p) => { p.slip.front = true; if (scale === 'city') p.slip.trains = 3; f(p); }, scale);
  it('allows neighbouring stops at 20 m/s but not at 25', () => {
    expect(new Engine('slip', front()).notices).toEqual([]);
    const n = new Engine('slip', front((p) => (p.slip.speed = 25))).notices;
    expect(n).toHaveLength(1);
    expect(n[0].need!).toBeGreaterThan(n[0].have!);
  });
  it('gets nearly everyone to the right car without a detour by default', () => {
    const e = new Engine('slip', front());
    e.advanceTo(3600);
    check(e);
    expect(e.finished.filter((r) => r.detour).length / e.finished.length).toBeLessThan(0.02);
  });
  it('works at city scale too', () => {
    expect(new Engine('slip', front(() => {}, 'city')).notices).toEqual([]);
  });
});

describe('pods', () => {
  it('keeps the whole fleet and never mixes groups without sharing', () => {
    const e = new Engine('pods', defaultParams());
    e.advanceTo(1800);
    const pods = e.vehicles().filter((v) => v.kind === 'pod');
    expect(pods.length).toBe(540);
    for (const v of pods) expect(new Set(v.car!.people().map((r) => r.party)).size).toBeLessThanOrEqual(1);
  });
  it('fills pods better with sharing on', () => {
    const load = (sharing: boolean) => {
      const e = new Engine('pods', tweak((p) => { p.pods.sharing = sharing; p.crowd.perHour = 12000; }));
      e.advanceTo(1800);
      return e.finished.length;
    };
    expect(load(true)).toBeGreaterThan(load(false));
  });
});

describe('fleet counts', () => {
  it.each(['subway', 'collector', 'slip', 'sleeve'] as const)('%s bills for exactly the cars it runs', (id) => {
    for (const scale of ['sketch', 'city'] as const) {
      const e = new Engine(id, defaultParams(scale));
      for (const t of [0, 500, 1700]) {
        e.advanceTo(t);
        const views = e.vehicles();
        expect(views.filter((v) => v.kind !== 'shell' && v.kind !== 'aisle').length).toBe(e.fleet.cars);
        expect(views.filter((v) => v.kind === 'shell').length).toBe(e.fleet.sleeves ?? 0);
      }
    }
  });
});
