import { describe, expect, it } from 'vitest';
import { STATIONS } from '../src/content/stations';
import { nameEvery } from '../src/render/city';
import { capacity, LADDER } from '../src/sim/capacity';
import { Engine } from '../src/sim/engine';
import { defaultParams, FIELDS, sanitize } from '../src/sim/params';
import { standardHour } from '../src/sim/standardHour';
import { DESIGN_IDS } from '../src/sim/types';

const p = defaultParams('city');
const hours = Object.fromEntries(DESIGN_IDS.map((id) => [id, standardHour(id, p)]));

describe('the city line', () => {
  it('runs like a real big-city loop: about 80 minutes round, at about 33 km/h', () => {
    const { lap } = (new Engine('subway', p) as any).design;
    expect(lap / 60).toBeGreaterThan(78);
    expect(lap / 60).toBeLessThan(82);
    expect(((p.world.stations * p.world.spacing) / lap) * 3.6).toBeCloseTo(33, 0);
  });
  it('has long subway trips, which never stopping shortens by over ten minutes', () => {
    expect(hours.subway.trip.p90).toBeGreaterThan(35 * 60);
    for (const id of ['collector', 'slip', 'sleeve', 'pods'] as const) expect(hours.subway.trip.p90 - hours[id].trip.p90).toBeGreaterThan(600);
  });
  it.each(DESIGN_IDS)('%s copes by default, with nothing to warn about', (id) => {
    expect(hours[id].stuck).toBe(0);
    expect(hours[id].detours).toBeLessThan(0.03);
    expect(new Engine(id, p).notices).toEqual([]);
  });
  it('fits inside its own slider limits', () => {
    expect(sanitize(p)).toEqual(p);
  });
  it('has a different name for every station the slider allows', () => {
    const most = FIELDS.world.find((f) => f.key === 'stations')!.max;
    expect(new Set(STATIONS.slice(0, most)).size).toBe(most);
    for (let n = 6; n <= most; n++) expect(n / nameEvery(n)).toBeLessThanOrEqual(12);
  });
  it('gets the same capacity from the shorter search as from the full one', () => {
    const line = { ...p, world: { ...p.world, stations: 16 }, subway: { ...p.subway, trains: 11 } };
    const full = capacity('subway', line, undefined, LADDER.full);
    for (const ladder of [LADDER.long, LADDER.limitOnly]) expect(capacity('subway', line, undefined, ladder)).toMatchObject({ perHour: full.perHour, atLeast: full.atLeast });
  });
});
