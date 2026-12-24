import { describe, expect, it } from 'vitest';
import { costs } from '../src/sim/costs';
import { Tail } from '../src/sim/designs/tail';
import { Engine } from '../src/sim/engine';
import { defaultParams, type Params } from '../src/sim/params';
import { standardHour } from '../src/sim/standardHour';
import type { Rider } from '../src/sim/types';
import { cheapest, option, type Option, trainCounts, withTrains } from '../src/sim/versus';

const tweak = (f: (p: Params) => void, scale: 'sketch' | 'city' = 'sketch') => {
  const p = defaultParams(scale);
  f(p);
  return p;
};
const design = (id: 'slip' | 'sleeve', p: Params) => (new Engine(id, p) as any).design as Tail;

describe('joining at the back', () => {
  it('matches the hand calculation for how long the way through is open', () => {
    // 1,100 m less two ramps (180 m at 18 m/s, 269 m at 22) and the gap, at that speed, less closing up and 2 s for the doors.
    // Slip: 10 m gap closed at 2 m/s takes 7.2 s. City sleeve: 30 m at 3 m/s takes 13.3 s.
    const p = defaultParams('city');
    expect(design('slip', p).open).toBeCloseTo((1100 - 360 - 10) / 18 - 7.22 - 2, 1);
    expect(design('sleeve', p).open).toBeCloseTo((1100 - 537.8 - 30) / 22 - 13.33 - 2, 1);
    expect(design('slip', p).passes).toBe(62);
  });
  it.each(['slip', 'sleeve'] as const)('%s: people going one stop never leave the car they boarded', (id) => {
    const e = new Engine(id, defaultParams());
    const seen = new Map<Rider, Set<string>>();
    for (let t = 0; t < 2400; t += 2) {
      e.advanceTo(t);
      for (const v of e.vehicles()) for (const r of v.car?.people() ?? []) if (r.hops === 1 && !r.detour) seen.set(r, (seen.get(r) ?? new Set()).add(v.id));
    }
    expect(seen.size).toBeGreaterThan(200);
    for (const cars of seen.values()) expect(cars.size).toBe(1);
  });
  it.each(['slip', 'sleeve'] as const)('%s: nobody misses their way through on an ordinary day', (id) => {
    for (const scale of ['sketch', 'city'] as const) expect(standardHour(id, defaultParams(scale)).detours).toBeLessThan(0.03);
  });
  it('never sends more people through one opening than it can pass', () => {
    const p = tweak((q) => (q.crowd.perHour = 60000), 'city');
    const e = new Engine('slip', p);
    const most = design('slip', p).passes;
    e.advanceTo(600);
    const group = '0.0';
    let inside = new Set<Rider>();
    let crossed = 0;
    let tail = '';
    for (let t = 600; t < 1500; t += 0.5) {
      e.advanceTo(t);
      const views = e.vehicles();
      const now = new Set(views.filter((v) => v.group === group).flatMap((v) => v.car!.people()));
      const rear = views.filter((v) => v.group === group).reduce((x, v) => (v.s < x.s ? v : x));
      const docked = views.find((v) => v.kind === 'slip' && v.lane === 0 && v.side === 0 && Math.abs(v.s - (rear.s - rear.len)) < 1e-6)?.id ?? tail;
      if (docked !== tail) [tail, crossed] = [docked, 0];
      crossed += [...now].filter((r) => !inside.has(r)).length + [...inside].filter((r) => !now.has(r)).length;
      if (t > 700) expect(crossed).toBeLessThanOrEqual(most + 1);
      inside = now;
    }
  });
  it('slows down, and says so, when the car could not join and drop off between stations', () => {
    for (const id of ['slip', 'sleeve'] as const) {
      const e = new Engine(id, tweak((p) => (p[id].speed = 35)));
      expect(e.notices.some((n) => n.kind === 'limit' && n.field === 'speed')).toBe(true);
      expect((e as any).design.open).toBeGreaterThanOrEqual(8 - 1e-6);
    }
  });
  it('charges the sleeve for its width and second rails, and nothing extra for the slip train', () => {
    const p = defaultParams('city');
    const main = (id: 'slip' | 'sleeve' | 'subway') => costs(id, p, standardHour(id, p)).capital.mainTrack;
    expect(main('slip')).toBe(main('subway'));
    // 2 m car, two 1.2 m aisles, two walls: 4.8 m against 2.9 m.
    expect(main('sleeve')).toBeCloseTo(88 * (55 * (1 + 1.9 * 0.12) + 3), 6);
  });
});

describe('more trains, or a sleeve?', () => {
  it('shortens trains as they get more frequent, without losing seats', () => {
    const p = defaultParams('city');
    for (const id of ['slip', 'sleeve'] as const)
      for (const n of [2, 4, 5, 10, 12]) {
        const q = withTrains(p, id, n)[id];
        expect(q.trains * q.cars).toBeGreaterThanOrEqual(12);
      }
  });
  it('tries more trains on a longer line, and the same as ever on the small one', () => {
    expect(trainCounts('slip', defaultParams())).toEqual([2, 3, 4, 5, 6, 8, 10, 12]);
    expect(trainCounts('sleeve', defaultParams('city'))).toEqual([7, 10, 13, 17, 20, 27, 33, 40]);
  });
  it('leaves out train counts that do not fit', () => {
    expect(option('slip', defaultParams(), 16)).toBeNull();
  });
  it('picks the cheapest option with room to spare', () => {
    // City trains on a 12 km line, which is quicker to try.
    const p = tweak((q) => {
      Object.assign(q.world, { stations: 12, spacing: 1000, accel: 1.1 });
      Object.assign(q.slip, { speed: 20, trains: 12 });
      Object.assign(q.sleeve, { speed: 20, trains: 4 });
    }, 'city');
    const at = (id: 'slip' | 'sleeve', n: number) => option(id, p, n)!;
    const slip = [at('slip', 10), at('slip', 12)];
    const sleeve = [at('sleeve', 3), at('sleeve', 4), at('sleeve', 6)];
    expect(cheapest('slip', p, slip)!.trains).toBe(12);
    expect(cheapest('sleeve', p, sleeve)!.trains).toBe(4);
    expect(cheapest('slip', p, [] as Option[])).toBeNull();
  }, 60000);
});
