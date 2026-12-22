import { describe, expect, it } from 'vitest';
import { Demand } from '../src/sim/demand';
import { runPos, runTime } from '../src/sim/motion';
import { defaultParams, sanitize } from '../src/sim/params';
import { Routes } from '../src/sim/routes';

describe('motion', () => {
  it('takes about 68 s to cover 1,000 m stop to stop', () => {
    expect(runTime(1000, 20, 1.1)).toBeCloseTo(68.18, 1);
  });
  it.each([[1000, 20, 1.1], [300, 35, 0.6]])('respects speed and acceleration limits over %d m', (d, v, a) => {
    const h = 0.1;
    let speed = 0;
    for (let t = 0; t <= runTime(d, v, a) + 1; t += h) {
      const next = (runPos(d, v, a, t + h) - runPos(d, v, a, t)) / h;
      expect(next).toBeLessThanOrEqual(v + 1e-6);
      expect(Math.abs(next - speed)).toBeLessThanOrEqual(a * h + 1e-6);
      speed = next;
    }
    expect(runPos(d, v, a, 1e4)).toBe(d);
  });
});

describe('demand', () => {
  it('is repeatable, close to the asked rate, and never goes nowhere', () => {
    const p = defaultParams();
    const a = new Demand(p).until(36000);
    expect(a).toEqual(new Demand(p).until(36000));
    const people = a.reduce((n, s) => n + s.size, 0);
    expect(Math.abs(people / 60000 - 1)).toBeLessThan(0.05);
    expect(a.every((s) => s.origin !== s.dest)).toBe(true);
  });
  it('gives the same crowd however it is stepped', () => {
    const p = defaultParams();
    const d = new Demand(p);
    const parts = [];
    for (let t = 0; t <= 600; t += 0.5) parts.push(...d.until(t));
    expect(parts).toEqual(new Demand(p).until(600));
  });
  it('sends the chosen share downtown in rush hour, even with one downtown station', () => {
    const p = defaultParams();
    Object.assign(p.crowd, { shape: 'rush', rushShare: 100, downtownA: 5, downtownB: 5 });
    const s = new Demand(p).until(3600).filter((x) => x.origin !== 5);
    expect(s.every((x) => x.dest === 5)).toBe(true);
  });
  it('allows an empty system', () => {
    const p = defaultParams();
    p.crowd.perHour = 0;
    expect(new Demand(p).until(1e6)).toEqual([]);
  });
});

describe('routes', () => {
  const links = (min: number) =>
    [0, 1].flatMap((lane) => Array.from({ length: 11 }, (_, i) => ({ lane, hops: i + 1, time: 100 + 50 * (i + 1) }))).filter((l) => l.hops >= min);
  it('goes the shorter way and splits halfway trips', () => {
    const r = new Routes(12, links(1));
    expect(r.next(0, 3, 0)).toMatchObject({ lane: 0, hops: 3 });
    expect(r.next(0, 9, 0)).toMatchObject({ lane: 1, hops: 3 });
    expect(r.next(0, 6, 0).lane).not.toBe(r.next(0, 6, 1).lane);
  });
  it('overshoots and comes back when neighbours cannot be reached directly', () => {
    const r = new Routes(12, links(2));
    const first = r.next(0, 1, 0);
    expect(r.complete).toBe(true);
    expect([2, 3]).toContain(first.hops);
    expect(r.cost(0, 1)).toBe(200 + 250);
  });
});

describe('sanitize', () => {
  it('falls back field by field', () => {
    const p = sanitize({ world: { stations: 'lots', spacing: 1e9, accel: NaN }, crowd: { perHour: 1000 }, subway: null });
    expect(p.world).toMatchObject({ stations: 12, spacing: 2500, accel: 1.1 });
    expect(p.crowd.perHour).toBe(1000);
    expect(p.subway).toEqual(defaultParams().subway);
    expect(sanitize('junk')).toEqual(defaultParams());
  });
});
