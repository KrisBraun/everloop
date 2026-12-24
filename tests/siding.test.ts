import { describe, expect, it } from 'vitest';
import { Engine } from '../src/sim/engine';
import { defaultParams } from '../src/sim/params';
import { glide, sideAt, sidingAt } from '../src/sim/siding';

const cases = [['slip', false], ['slip', true], ['sleeve', false], ['pods', false]] as const;

describe.each(['sketch', 'city'] as const)('side tracks, %s', (scale) => {
  it.each(cases)('%s (front %s): vehicles leave and rejoin the main track only at the switches, clear of the train', (id, front) => {
    const p = defaultParams(scale);
    p.slip.front = front;
    const e = new Engine(id, p);
    const g = e.siding!;
    // The switches fit between two stations, and a stopped car stands wholly on the side track.
    expect(g.end - g.start).toBeLessThan(p.world.spacing);
    expect(sidingAt(g, 0)).toBe(1);
    expect(sidingAt(g, id === 'pods' ? -p.pods.docks * 5 : -e.phys.carLen)).toBe(1);
    let switching = 0;
    for (let t = 0; t < 400; t += 0.5) {
      e.advanceTo(t);
      const views = e.vehicles();
      const trains = views.filter((v) => v.kind === 'train' || v.kind === 'shell');
      for (const v of views) {
        if (!v.via) continue;
        // The rails are drawn at the stations, so that is where every vehicle has to switch.
        for (const x of [v.via, v.glide?.via ?? v.via]) expect([x.from % p.world.spacing, x.to % p.world.spacing].map(Math.abs)).toEqual([0, 0]);
        if (!v.moving) continue;
        const rear = sideAt(g, v.via, v.s - v.len);
        expect(v.side).toBe(sideAt(g, v.via, v.s));
        if ((v.side === 0 || v.side === 1) && rear === v.side) continue;
        switching++;
        // Partly across: it must not overlap its own train.
        for (const x of trains)
          if (x.group === v.group) expect(x.s - x.len >= v.s - 0.01 || x.s <= v.s - v.len + 0.01).toBe(true);
      }
    }
    expect(switching).toBeGreaterThan(20);
  });
});

it('glides from standstill to standstill at the real braking rate', () => {
  const [v, a] = [20, 1.1];
  const brake = (v * v) / 2 / a;
  for (const t of [0, 3, 10, 18]) expect(glide(0, 1000, v * t - brake, brake)).toBeCloseTo(0.5 * a * t * t, 6);
  expect(glide(0, 1000, 500, brake)).toBe(500);
  expect(glide(0, 1000, 5000, brake)).toBe(1000);
});
