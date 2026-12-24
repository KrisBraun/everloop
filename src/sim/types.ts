export type DesignId = 'subway' | 'skip' | 'collector' | 'slip' | 'sleeve' | 'pods';
export const DESIGN_IDS: DesignId[] = ['subway', 'skip', 'collector', 'slip', 'sleeve', 'pods'];

/** One person. Stations are numbered globally unless a name ends in K (counted along a lane). */
export interface Rider {
  id: number;
  party: number;
  size: number;
  origin: number;
  dest: number;
  /** When they entered the platform. */
  t0: number;
  tEnd: number;
  state: 'platform' | 'aboard' | 'done';
  lane: number;
  station: number;
  /** Where they plan to get off next, and how many stops away that was when they boarded. */
  alightK: number;
  hops: number;
  since: number;
  wait: number;
  detour: boolean;
  seat: number;
  /** Front-joining slip train only: the launch number of the car they need to be in. */
  targetM: number;
  walkUntil: number;
  walkDir: number;
  walkTime: number;
  burst: boolean;
  vip: Traveller | null;
}

export interface Traveller {
  key: string;
  name: string;
  shape: 'star' | 'diamond' | 'triangle' | 'square';
  origin: number;
  dest: number;
}

/** Something that holds people. Seats are stable, so each dot keeps its place. */
export class Car {
  seats: (Rider | null)[];
  n = 0;
  budget = 0;
  constructor(public cap: number) {
    this.seats = new Array(cap).fill(null);
  }
  get full() {
    return this.n >= this.cap;
  }
  add(r: Rider) {
    const i = this.seats.indexOf(null);
    if (i < 0) throw new Error('car is over capacity');
    this.seats[i] = r;
    r.seat = i;
    this.n++;
  }
  remove(r: Rider) {
    if (this.seats[r.seat] !== r) throw new Error('rider is not in this car');
    this.seats[r.seat] = null;
    this.n--;
  }
  /** A snapshot, so callers can remove people while looping. */
  people(): Rider[] {
    return this.seats.filter((r): r is Rider => r !== null);
  }
}

export type VehicleKind = 'train' | 'collector' | 'slip' | 'sleeve' | 'shell' | 'aisle' | 'pod' | 'carrier';

/** Where a vehicle is right now. `s` is its front, in metres along its own lane. */
export interface VehicleView {
  id: string;
  /** Which train it belongs to, if any, so the camera can follow a train as its cars change. */
  group?: string;
  kind: VehicleKind;
  lane: number;
  s: number;
  len: number;
  /** 0 main track, 1 side track, 2 and up parked beside it. Fractions are mid-switch. */
  side: number;
  /** Places back from the group's front; the loop view uses it to spread small vehicles out. */
  ex: number;
  car: Car | null;
  moving: boolean;
  /** The stations it runs between, in metres along its lane, if it follows the side tracks there. */
  via?: { from: number; to: number };
  /**
   * For the loop view, which stretches trains: `at` is where it would be had it never been standing still,
   * and `ex` its place in the train. Stays set for a while after stopping, as a stretched train takes longer to pass.
   */
  glide?: { lane: number; via: { from: number; to: number }; from: number; to: number; at: number; ex: number };
  /** Width compared with an ordinary car, and how far off-centre it sits. Default 1 and 0. */
  tall?: number;
  off?: number;
}

/** A way to get from one platform to another without changing. */
export interface Link {
  lane: number;
  hops: number;
  time: number;
}

export interface Notice {
  kind: 'tight' | 'limit' | 'info';
  text: string;
  /** For 'tight': seconds needed and available to get off at the next station. */
  need?: number;
  have?: number;
  /** Setting that caused it, for highlighting its slider. */
  field?: string;
}
