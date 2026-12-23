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
    s = { ...s, burst: { station: 2, people: 750 }, burstOn: true, travellers: [{ ...s.travellers[0], name: 'Zoë & Co', dest: 9 }, s.travellers[1]] };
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
      for (const t of s.travellers) expect(t.origin).toBeLessThan(12);
      expect(s.burst.people).toBe(300);
    });
  it('shares the line between scales but keeps vehicle sizes apart', () => {
    let s = change(defaults(), 'slip', 'speed', 25);
    s = change(s, 'slip', 'carCap', 60);
    expect(s.city.slip.speed).toBe(25);
    expect(s.city.slip.carCap).toBe(150);
  });
  it('moves people off stations that no longer exist', () => {
    const s = change(defaults(), 'world', 'stations', 6);
    expect(Math.max(...s.travellers.flatMap((t) => [t.origin, t.dest]), s.burst.station)).toBeLessThan(6);
  });
});
