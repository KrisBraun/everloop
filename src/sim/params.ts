import type { DesignId } from './types';

export type Scale = 'sketch' | 'city';

export interface TrainParams { speed: number; trains: number; cars: number; carCap: number; dwell: number }
export interface SkipParams extends TrainParams { skipOneIn: number }
export interface CollectorParams { speed: number; trains: number; cars: number; carCap: number; collectorCap: number; dockFlow: number; minDock: number }
export interface SlipParams {
  speed: number; trains: number; cars: number; carCap: number; tailCap: number; gangway: number; dock: number;
  /** The original version: cars join at the front and work their way back. The settings below apply only to it. */
  front: boolean;
  frontCars: number; walk: number; spare: number;
}
export interface SleeveParams { speed: number; trains: number; cars: number; carCap: number; carWidth: number; aisle: number; doors: number; dock: number }
export interface PodParams { speed: number; carriers: number; docks: number; berths: number; fleet: number; share4: number; load: number; sharing: boolean }

export interface Params {
  scale: Scale;
  seed: number;
  world: { stations: number; spacing: number; accel: number; twoWay: boolean };
  crowd: {
    perHour: number;
    shape: 'even' | 'rush';
    rushShare: number;
    downtownA: number;
    downtownB: number;
    group2: number;
    group3: number;
    group4: number;
  };
  subway: TrainParams;
  skip: SkipParams;
  collector: CollectorParams;
  slip: SlipParams;
  sleeve: SleeveParams;
  pods: PodParams;
  prices: Prices;
}

/** Round, editable assumptions in US dollars. Checked for order of magnitude only (see README). */
export interface Prices {
  mainTrack: number; // $M per km of single main track, tunnel included
  sideTrack: number; // $M per km of side track, widening included
  station: number; // $M each
  junction: number; // $M per set of points
  car: number; // $M per train, collector or slip car
  pod: number; // $M per pod
  dock: number; // $M per carrier dock
  berth: number; // $M per pod berth
  wider: number; // % added to the main track price per extra metre of train width
  innerRails: number; // $M per km for the sleeve train's second pair of rails
  sleeve: number; // $M per sleeve section
  podTrack: number; // pod tunnels are narrower: share of the normal track price
  energy: number; // $ per kWh
  carKm: number; // $ upkeep per car-km
  podKm: number; // $ upkeep per pod-km
  dockKm: number; // $ upkeep per carrier dock per km; about the same per tonne as rail cars
  trackKm: number; // $M upkeep per track-km per year
  stationYear: number; // $M staff and upkeep per station per year
  trainYear: number; // $M staff per core train per year
  busyHours: number; // busy-hour equivalents per year
  years: number;
  interest: number; // % a year, after inflation
}

/** Vehicle sizes and weights that go with each scale. Not on sliders. */
export interface Physical {
  carLen: number;
  carTare: number;
  carKW: number;
  doorFlow: number; // people per second through one car's doors
  stationKW: number;
  width: number; // ordinary car, outside, metres
  crowd: number; // standing people per m²
}
export const PHYSICAL: Record<Scale, Physical> = {
  sketch: { carLen: 12, carTare: 14000, carKW: 10, doorFlow: 2.5, stationKW: 40, width: 2.5, crowd: 2 },
  city: { carLen: 20, carTare: 36000, carKW: 30, doorFlow: 7, stationKW: 150, width: 2.9, crowd: 4 },
};
export const POD = { pitch: 5, len: 4, tare2: 550, tare4: 800, dockTare: 350, kW: 0.4, dockKW: 0.1, unload: 8 };
export const RIDER_KG = 75;
export const WALL = 0.2; // metres
/** People per second per metre of width, in a steady one-way crowd. */
export const WALK_FLOW = 1.3;

export function defaultParams(scale: Scale = 'sketch'): Params {
  const city = scale === 'city';
  const cap = city ? 150 : 40;
  const cars = city ? 4 : 2;
  // Each design's best speed at city size, weighing yearly cost against riders' time, if it still copes with
  // trips mostly downtown. Faster than this, the slip train's opening is too short for that crowd, the collector
  // needs a second side track, the sleeve can't dock in time and the pods' side tracks run into each other.
  const speed = city ? { subway: 25, skip: 25, collector: 22, slip: 18, sleeve: 22, pods: 26 } : { subway: 20, skip: 20, collector: 20, slip: 20, sleeve: 20, pods: 20 };
  const dwell = city ? 30 : 25;
  return {
    scale,
    seed: 7,
    // City size is a loop like Beijing's Line 10: longer, with gentler acceleration and longer stops.
    world: { stations: city ? 40 : 12, spacing: city ? 1100 : 1000, accel: city ? 0.9 : 1.1, twoWay: true },
    crowd: {
      perHour: city ? 40000 : 6000,
      shape: 'even', rushShare: 50, downtownA: 3, downtownB: 4,
      group2: 20, group3: 6, group4: 4,
    },
    subway: { speed: speed.subway, trains: city ? 23 : 6, cars, carCap: cap, dwell },
    skip: { speed: speed.skip, trains: city ? 21 : 6, cars, carCap: cap, dwell, skipOneIn: 3 },
    collector: { speed: speed.collector, trains: city ? 11 : 3, cars, carCap: cap, collectorCap: cap, dockFlow: city ? 10 : 3, minDock: 25 },
    slip: {
      speed: speed.slip, trains: city ? 14 : 3, cars: city ? 4 : 2, carCap: cap, tailCap: city ? 200 : 50, gangway: 2, dock: 2,
      front: false, frontCars: city ? 3 : 4, walk: 1.3, spare: 10,
    },
    sleeve: { speed: speed.sleeve, trains: city ? 11 : 3, cars: city ? 4 : 2, carCap: cap, carWidth: city ? 2 : 1.5, aisle: city ? 1.2 : 0.8, doors: city ? 7 : 2.5, dock: 3 },
    pods: {
      speed: speed.pods, carriers: city ? 96 : 12, docks: city ? 40 : 16,
      berths: city ? 80 : 12, fleet: city ? 8660 : 540, share4: 25, load: 20, sharing: false,
    },
    prices: city
      ? { mainTrack: 55, sideTrack: 45, station: 120, junction: 8, car: 3, wider: 12, innerRails: 3, sleeve: 4.5, pod: 0.12, dock: 0.06, berth: 0.8, podTrack: 0.7,
          energy: 0.12, carKm: 3, podKm: 0.15, dockKm: 0.03, trackKm: 0.5, stationYear: 3, trainYear: 1, busyHours: 3600, years: 40, interest: 3 }
      : { mainTrack: 35, sideTrack: 28, station: 30, junction: 5, car: 1.5, wider: 12, innerRails: 2, sleeve: 2.3, pod: 0.12, dock: 0.06, berth: 0.8, podTrack: 0.8,
          energy: 0.12, carKm: 1.5, podKm: 0.15, dockKm: 0.04, trackKm: 0.3, stationYear: 0.8, trainYear: 1, busyHours: 3600, years: 40, interest: 3 },
  };
}

/** `front` limits a slip train setting to the front-joining version, or to the rear-joining one. */
export interface Field { key: string; label: string; min: number; max: number; step: number; unit?: string; int?: boolean; front?: boolean; /** Highest slider setting on the small line. */ small?: number }

const speed: Field = { key: 'speed', label: 'Cruise speed', min: 10, max: 35, step: 1, unit: 'm/s' };
const trains = (small: number): Field => ({ key: 'trains', label: 'Trains each way', min: 1, max: 100, small, step: 1, int: true });
const cars = (min: number): Field => ({ key: 'cars', label: 'Cars per train', min, max: 8, step: 1, int: true });
const carCap: Field = { key: 'carCap', label: 'People per car', min: 10, max: 200, step: 5, int: true };
const dock: Field = { key: 'dock', label: 'Docking speed, relative to the train', min: 1, max: 6, step: 0.5, unit: 'm/s' };
const dwell: Field = { key: 'dwell', label: 'Time at each stop', min: 10, max: 60, step: 1, unit: 's' };

export const FIELDS: Record<'world' | 'crowd' | 'prices' | DesignId, Field[]> = {
  world: [
    { key: 'stations', label: 'Stations', min: 6, max: 48, small: 20, step: 1, int: true },
    { key: 'spacing', label: 'Distance between stations', min: 500, max: 2500, step: 50, unit: 'm' },
    { key: 'accel', label: 'Acceleration and braking', min: 0.6, max: 2, step: 0.1, unit: 'm/s²' },
  ],
  crowd: [
    { key: 'perHour', label: 'Riders per hour', min: 0, max: 120000, step: 250, int: true },
    { key: 'rushShare', label: 'Trips heading downtown', min: 0, max: 100, step: 5, unit: '%' },
    { key: 'downtownA', label: 'Downtown station', min: 0, max: 47, step: 1, int: true },
    { key: 'downtownB', label: 'Second downtown station', min: 0, max: 47, step: 1, int: true },
    { key: 'group2', label: 'Groups of two', min: 0, max: 40, step: 1, unit: '%' },
    { key: 'group3', label: 'Groups of three', min: 0, max: 30, step: 1, unit: '%' },
    { key: 'group4', label: 'Groups of four', min: 0, max: 30, step: 1, unit: '%' },
  ],
  subway: [speed, trains(24), cars(1), carCap, dwell],
  skip: [speed, trains(24), cars(1), carCap, dwell, { key: 'skipOneIn', label: 'Skip one station in', min: 3, max: 6, step: 1, int: true }],
  collector: [
    speed, trains(16), cars(1), carCap,
    { key: 'collectorCap', label: 'People per collector', min: 10, max: 300, step: 5, int: true },
    { key: 'dockFlow', label: 'Crossing rate, each way', min: 0.5, max: 20, step: 0.5, unit: 'people/s' },
    { key: 'minDock', label: 'Shortest acceptable docking', min: 5, max: 60, step: 1, unit: 's' },
  ],
  slip: [
    speed, trains(16), { ...cars(1), label: 'Main cars per train', front: false }, { ...cars(2), key: 'frontCars', front: true }, carCap,
    { key: 'tailCap', label: 'People per station car', min: 10, max: 300, step: 5, int: true, front: false },
    { key: 'gangway', label: 'People through one opening', min: 0.5, max: 8, step: 0.25, unit: 'people/s' },
    { ...dock, front: false },
    { key: 'walk', label: 'Walking speed inside the train', min: 0.6, max: 2.5, step: 0.1, unit: 'm/s', front: true },
    { key: 'spare', label: 'Room kept free when boarding', min: 0, max: 60, step: 5, unit: '%', front: true },
  ],
  sleeve: [
    speed, trains(16), { ...cars(1), label: 'Main cars per train' }, carCap,
    { key: 'carWidth', label: 'Width of the station car', min: 1, max: 3, step: 0.1, unit: 'm' },
    { key: 'aisle', label: 'Width of each aisle', min: 0.6, max: 2, step: 0.1, unit: 'm' },
    { key: 'doors', label: 'People through the doors, each side', min: 1, max: 15, step: 0.5, unit: 'people/s' },
    dock,
  ],
  pods: [
    speed,
    { key: 'carriers', label: 'Carriers each way', min: 1, max: 250, step: 1, int: true },
    { key: 'docks', label: 'Docks per carrier', min: 2, max: 40, step: 1, int: true },
    { key: 'berths', label: 'Loading berths per station', min: 2, max: 160, step: 2, int: true },
    { key: 'fleet', label: 'Pods in the fleet', min: 20, max: 30000, step: 20, int: true },
    { key: 'share4', label: 'Four-seat pods', min: 0, max: 100, step: 5, unit: '%' },
    { key: 'load', label: 'Time to board a pod', min: 5, max: 60, step: 1, unit: 's' },
  ],
  prices: [
    { key: 'mainTrack', label: 'Main track', min: 0, max: 500, step: 1, unit: '$M/km' },
    { key: 'sideTrack', label: 'Side track', min: 0, max: 500, step: 1, unit: '$M/km' },
    { key: 'station', label: 'Station', min: 0, max: 1000, step: 5, unit: '$M' },
    { key: 'junction', label: 'Junction', min: 0, max: 100, step: 1, unit: '$M' },
    { key: 'car', label: 'Rail car', min: 0, max: 20, step: 0.1, unit: '$M' },
    { key: 'sleeve', label: 'Sleeve section', min: 0, max: 30, step: 0.1, unit: '$M' },
    { key: 'wider', label: 'Wider tunnel, extra per metre', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'innerRails', label: 'Second pair of rails', min: 0, max: 50, step: 0.5, unit: '$M/km' },
    { key: 'pod', label: 'Pod', min: 0, max: 2, step: 0.01, unit: '$M' },
    { key: 'dock', label: 'Carrier dock', min: 0, max: 2, step: 0.01, unit: '$M' },
    { key: 'berth', label: 'Pod berth', min: 0, max: 10, step: 0.1, unit: '$M' },
    { key: 'podTrack', label: 'Pod track price, share of normal', min: 0.2, max: 1.5, step: 0.05 },
    { key: 'energy', label: 'Electricity', min: 0, max: 1, step: 0.01, unit: '$/kWh' },
    { key: 'carKm', label: 'Rail car upkeep', min: 0, max: 20, step: 0.1, unit: '$/km' },
    { key: 'podKm', label: 'Pod upkeep', min: 0, max: 5, step: 0.01, unit: '$/km' },
    { key: 'dockKm', label: 'Carrier upkeep, per dock', min: 0, max: 1, step: 0.01, unit: '$/km' },
    { key: 'trackKm', label: 'Track upkeep', min: 0, max: 5, step: 0.05, unit: '$M/km/yr' },
    { key: 'stationYear', label: 'Station running cost', min: 0, max: 20, step: 0.1, unit: '$M/yr' },
    { key: 'trainYear', label: 'Staff per core train', min: 0, max: 10, step: 0.1, unit: '$M/yr' },
    { key: 'busyHours', label: 'Busy hours per year', min: 500, max: 8760, step: 100 },
    { key: 'years', label: 'Years to pay off', min: 5, max: 100, step: 5 },
    { key: 'interest', label: 'Interest after inflation', min: 0, max: 12, step: 0.5, unit: '%' },
  ],
};

/** Repairs anything missing, malformed or out of range, field by field. Accepts unknown input. */
export function sanitize(input: unknown): Params {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
  const out = defaultParams(src.scale === 'city' ? 'city' : 'sketch') as any;
  if (Number.isFinite(src.seed)) out.seed = Math.abs(Math.trunc(src.seed)) % 1e9;
  for (const [section, fields] of Object.entries(FIELDS)) {
    const given = src[section];
    if (!given || typeof given !== 'object') continue;
    for (const f of fields) {
      const v = given[f.key];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const c = Math.min(f.max, Math.max(f.min, v));
      out[section][f.key] = f.int ? Math.round(c) : c;
    }
  }
  if (typeof src.world?.twoWay === 'boolean') out.world.twoWay = src.world.twoWay;
  if (src.crowd?.shape === 'rush' || src.crowd?.shape === 'even') out.crowd.shape = src.crowd.shape;
  if (typeof src.slip?.front === 'boolean') out.slip.front = src.slip.front;
  if (typeof src.pods?.sharing === 'boolean') out.pods.sharing = src.pods.sharing;
  const last = out.world.stations - 1;
  out.crowd.downtownA = Math.min(out.crowd.downtownA, last);
  out.crowd.downtownB = Math.min(out.crowd.downtownB, last);
  return out as Params;
}
