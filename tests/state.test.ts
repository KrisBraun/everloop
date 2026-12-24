import { describe, expect, it } from 'vitest';
import { change, defaults, fromHash, toHash } from '../src/state';

describe('share links', () => {
  it('round-trips a changed scenario', () => {
    let s = defaults();
    s = change(s, 'world', 'spacing', 1500);
    s = change(s, 'slip', 'speed', 25);
    s = change(s, 'crowd', 'perHour', 9000);
    s = change(s, 'pods', 'sharing', true);
    s = change(s, 'slip', 'front', true);
    s = change(s, 'sleeve', 'aisle', 1);
    const [a, b] = s.people.sketch.travellers;
    s = { ...s, burstOn: true, people: { ...s.people, sketch: { burst: { station: 2, people: 750 }, travellers: [{ ...a, name: 'Zoë & Co', dest: 9 }, b] } } };
    s = change({ ...s, scale: 'city' }, 'world', 'stations', 44);
    s = { ...s, people: { ...s.people, city: { ...s.people.city, burst: { station: 43, people: 2000 } } } };
    expect(fromHash(toHash(s))).toEqual(s);
  });
  it('is empty for the defaults', () => {
    expect(toHash(defaults())).toBe('');
    expect(fromHash('')).toEqual(defaults());
  });
  it.each(['#%', '#null', '#[]', '#%7B%22sketch%22%3A5%7D', '#' + encodeURIComponent('{"who":[[null,99,"x"]],"burst":{"station":-4,"people":"many"}}')])(
    'survives a broken link: %s', (hash) => {
      const s = fromHash(hash);
      expect(s.sketch).toEqual(defaults().sketch);
      for (const t of s.people.sketch.travellers) expect(t.origin).toBeLessThan(12);
      expect(s.people.sketch.burst.people).toBe(300);
    });
  it('keeps the two lines apart, but shares how people and designs behave', () => {
    let s = defaults();
    for (const [section, key, v] of [['slip', 'speed', 25], ['slip', 'carCap', 60], ['subway', 'dwell', 40], ['subway', 'trains', 9], ['world', 'spacing', 1500], ['crowd', 'downtownA', 9]] as const)
      s = change(s, section, key, v);
    expect(s.city).toEqual(defaults().city);
    s = change(change(s, 'slip', 'gangway', 3), 'world', 'twoWay', false);
    expect([s.city.slip.gangway, s.city.world.twoWay]).toEqual([3, false]);
  });
  it('opens a link from before the city line grew on the new line', () => {
    const old = { scale: 'city', sketch: { world: { spacing: 1500 } }, city: { world: { spacing: 1500 }, slip: { trains: 10, speed: 25, carCap: 120 }, pods: { fleet: 6000 } }, burst: { station: 3, people: 500 }, who: [['Ana', 1, 9]] };
    const s = fromHash('#' + encodeURIComponent(JSON.stringify(old)));
    const d = defaults();
    expect(s.sketch.world.spacing).toBe(1500);
    expect(s.city).toEqual({ ...d.city, slip: { ...d.city.slip, carCap: 120 } });
    expect(s.people.city.burst).toEqual({ station: 3, people: 500 });
    expect(s.people.city.travellers[0]).toMatchObject({ name: 'Ana', origin: 1, dest: 9 });
  });
  it('moves people off stations that no longer exist', () => {
    const s = change(defaults(), 'world', 'stations', 6);
    expect(Math.max(...s.people.sketch.travellers.flatMap((t) => [t.origin, t.dest]), s.people.sketch.burst.station)).toBeLessThan(6);
    expect(s.people.city).toEqual(defaults().people.city);
  });
});
