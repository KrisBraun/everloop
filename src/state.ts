import { FIELDS, defaultParams, sanitize, type Params, type Scale } from './sim/params';
import { CHOSEN, type Setup } from './sim/search';
import type { Burst } from './sim/standardHour';
import { DESIGN_IDS, type DesignId, type Traveller } from './sim/types';

export interface Settings {
  scale: Scale;
  sketch: Params;
  city: Params;
  /** The stadium and the travellers name stations, so each line has its own. */
  people: Record<Scale, People>;
  /** Whether the comparison charts include the stadium crowd. */
  burstOn: boolean;
  tuning: Record<Scale, Tuning>;
}
/** How each design gets its trains. The numbers chosen for it aren't kept here, only what a person asked for. */
export interface Tuning {
  /** Longest acceptable P90 in minutes. Null follows the line. */
  limit: number | null;
  /** Percent spent above or below the starting point. */
  extra: Partial<Record<DesignId, number>>;
  /** Designs whose trains are set by hand. */
  manual: DesignId[];
}
export const LIMITS = { min: 2, max: 120 };
const untuned = (): Tuning => ({ limit: null, extra: {}, manual: [] });
export interface People { burst: Burst; travellers: Traveller[] }

const SHAPES: Traveller['shape'][] = ['star', 'diamond', 'triangle', 'square'];

const cast = (people: number, trips: [number, number][]): People => ({
  burst: { station: 6, people },
  travellers: trips.map(([origin, dest], i) => ({ key: 'abc'[i], name: ['Mara', 'Ives', 'Teo'][i], shape: SHAPES[i], origin, dest })),
});

export const defaults = (): Settings => ({
  scale: 'sketch',
  sketch: defaultParams('sketch'),
  city: defaultParams('city'),
  people: { sketch: cast(300, [[0, 4], [10, 3], [7, 8]]), city: cast(1000, [[0, 16], [34, 6], [7, 8]]) },
  burstOn: false,
  tuning: { sketch: untuned(), city: untuned() },
});

/** The two sizes are different lines with different vehicles. What people are like, and how a design works, is shared. */
const SIZED = new Set([
  'crowd.perHour', 'crowd.downtownA', 'crowd.downtownB', 'world.stations', 'world.spacing', 'world.accel', 'subway.cars', 'subway.carCap', 'skip.cars', 'skip.carCap', 'collector.cars', 'collector.carCap', 'collector.collectorCap',
  'collector.dockFlow', 'slip.cars', 'slip.frontCars', 'slip.carCap', 'slip.tailCap',
  'sleeve.cars', 'sleeve.carCap', 'sleeve.carWidth', 'sleeve.aisle', 'sleeve.doors', 'pods.carriers', 'pods.docks', 'pods.berths', 'pods.fleet',
]);
/** Settings with these names belong to the line, in every design. */
const LINE = new Set(['speed', 'dwell', 'trains']);
export type Section = 'world' | 'crowd' | 'prices' | DesignId;

export function change(s: Settings, section: Section, key: string, value: number | boolean | string): Settings {
  const both = section !== 'prices' && !LINE.has(key) && !SIZED.has(`${section}.${key}`);
  const set = (p: Params) => sanitize({ ...p, [section]: { ...(p[section] as object), [key]: value } });
  const out = { ...s };
  if (both || s.scale === 'sketch') out.sketch = set(s.sketch);
  if (both || s.scale === 'city') out.city = set(s.city);
  return section === 'world' && key === 'stations' ? repair(out) : out;
}

const tune = (s: Settings, patch: (t: Tuning) => Partial<Tuning>): Settings => ({ ...s, tuning: { ...s.tuning, [s.scale]: { ...s.tuning[s.scale], ...patch(s.tuning[s.scale]) } } });
/** These three act on the size being shown. */
export const setLimit = (s: Settings, limit: number | null) => tune(s, () => ({ limit }));
export const spend = (s: Settings, id: DesignId, percent: number) =>
  tune(s, (t) => {
    const { [id]: _, ...extra } = t.extra;
    return { extra: percent ? { ...extra, [id]: percent } : extra };
  });
/** Hands a design's trains over to the person, starting from the ones it has now. */
export function takeOver(s: Settings, id: DesignId, setup: Setup): Settings {
  if (s.tuning[s.scale].manual.includes(id)) return s;
  const p = s[s.scale];
  return tune({ ...s, [s.scale]: sanitize({ ...p, [id]: { ...p[id], ...setup } }) }, (t) => ({ manual: DESIGN_IDS.filter((d) => d === id || t.manual.includes(d)) }));
}
/** Goes back to choosing them automatically, and forgets the numbers set by hand. */
export function release(s: Settings, id: DesignId): Settings {
  const p = s[s.scale];
  return tune({ ...s, [s.scale]: { ...p, [id]: { ...p[id], ...usual(p, id) } } }, (t) => ({ manual: t.manual.filter((d) => d !== id) }));
}
/** The numbers a design has before anything is chosen for it. */
export const usual = (p: Params, id: DesignId): Setup => {
  const base = defaultParams(p.scale)[id] as unknown as Setup;
  return Object.fromEntries(CHOSEN[id].map((k) => [k, base[k]]));
};

/** Keeps stations, crowd size and names within bounds. */
export function repair(s: Settings): Settings {
  return { ...s, people: { sketch: settle(s.people.sketch, s.sketch), city: settle(s.people.city, s.city) } };
}
function settle(s: People, p: Params): People {
  const last = p.world.stations - 1;
  const st = (x: unknown, or: number) => (Number.isInteger(x) && (x as number) >= 0 ? Math.min(x as number, last) : Math.min(or, last));
  return {
    burst: { station: st(s.burst.station, 0), people: clampPeople(s.burst.people) },
    travellers: s.travellers.slice(0, SHAPES.length).map((t, i) => ({
      key: 'abcd'[i], shape: SHAPES[i], name: String(t.name ?? '').slice(0, 16), origin: st(t.origin, 0), dest: st(t.dest, 1),
    })),
  };
}
export const MAX_BURST = 3000;
export const clampPeople = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(MAX_BURST, Math.max(0, Math.round(n))) : 300);

type Diff = Record<string, Record<string, unknown>>;
function diff(p: Params): Diff {
  const base = defaultParams(p.scale) as any;
  const out: Diff = {};
  for (const section of Object.keys(FIELDS))
    for (const [k, v] of Object.entries((p as any)[section])) if (v !== base[section][k]) (out[section] ??= {})[k] = v;
  return out;
}

/**
 * Version 1 links had one short line for both sizes, and one set of people. Before version 3 nothing was chosen
 * automatically, so any train numbers in a link were set by hand.
 */
const VERSION = 3;

/** Keeps what an old link says about city vehicles, but not settings that only made sense on the short line. */
function modernise(city: any) {
  const out: any = {};
  for (const [section, given] of Object.entries(city && typeof city === 'object' ? city : {}))
    if (section !== 'world' && given && typeof given === 'object')
      out[section] = Object.fromEntries(Object.entries(given).filter(([k]) => !LINE.has(k) && k !== 'carriers' && k !== 'fleet'));
  if (typeof city?.world?.twoWay === 'boolean') out.world = { twoWay: city.world.twoWay };
  return out;
}

/** Packs only what differs from the defaults, to keep links short. */
export function toHash(s: Settings): string {
  const d = defaults();
  const out: Record<string, any> = {};
  if (s.scale !== 'sketch') out.scale = s.scale;
  for (const k of ['sketch', 'city'] as const) if (Object.keys(diff(s[k])).length) out[k] = diff(s[k]);
  if (s.burstOn) out.burstOn = true;
  for (const k of ['sketch', 'city'] as const) {
    const { burst, travellers } = s.people[k];
    const who = JSON.stringify(travellers) !== JSON.stringify(d.people[k].travellers);
    const crowd = JSON.stringify(burst) !== JSON.stringify(d.people[k].burst);
    if (who || crowd) (out.people ??= {} as any)[k] = { ...(crowd && { burst }), ...(who && { who: travellers.map((t) => [t.name, t.origin, t.dest]) }) };
  }
  for (const k of ['sketch', 'city'] as const) {
    const { limit, extra, manual } = s.tuning[k];
    const t = { ...(limit !== null && { limit }), ...(Object.keys(extra).length && { extra }), ...(manual.length && { manual }) };
    if (Object.keys(t).length) (out.tuning ??= {})[k] = t;
  }
  return Object.keys(out).length ? '#' + encodeURIComponent(JSON.stringify({ v: VERSION, ...out })) : '';
}

export function fromHash(hash: string): Settings {
  const d = defaults();
  let raw: any;
  try {
    raw = JSON.parse(decodeURIComponent(hash.replace(/^#/, '')));
  } catch {
    return d;
  }
  if (!raw || typeof raw !== 'object') return d;
  const sketch = sanitize({ ...raw.sketch, scale: 'sketch' });
  const old = raw.v !== 2 && raw.v !== VERSION;
  const given = { sketch: raw.sketch, city: old ? modernise(raw.city) : raw.city };
  const city = sanitize({ ...given.city, scale: 'city' });
  const tuning = (k: Scale): Tuning => {
    if (raw.v !== VERSION) return { ...untuned(), manual: DESIGN_IDS.filter((id) => CHOSEN[id].some((key) => typeof given[k]?.[id]?.[key] === 'number')) };
    const t = raw.tuning?.[k] ?? {};
    const extra = DESIGN_IDS.map((id) => [id, t.extra?.[id]]).filter(([, v]) => Number.isFinite(v) && v !== 0).map(([id, v]) => [id, Math.min(1000, Math.max(-100, v))]);
    return {
      limit: Number.isFinite(t.limit) ? Math.min(LIMITS.max, Math.max(LIMITS.min, Math.round(t.limit))) : null,
      extra: Object.fromEntries(extra),
      manual: Array.isArray(t.manual) ? DESIGN_IDS.filter((id) => t.manual.includes(id)) : [],
    };
  };
  const people = (k: Scale): People => {
    const given = (old ? raw : raw.people?.[k]) ?? {};
    const who = Array.isArray(given.who) ? given.who.filter(Array.isArray).map(([name, origin, dest]: any[]) => ({ name, origin, dest })) : null;
    return {
      burst: given.burst && typeof given.burst === 'object' ? { station: given.burst.station, people: given.burst.people } : d.people[k].burst,
      travellers: who?.length ? (who as Traveller[]) : d.people[k].travellers,
    };
  };
  return repair({
    ...d, sketch, city,
    scale: raw.scale === 'city' ? 'city' : 'sketch',
    people: { sketch: people('sketch'), city: people('city') },
    burstOn: raw.burstOn === true,
    tuning: { sketch: tuning('sketch'), city: tuning('city') },
  });
}
