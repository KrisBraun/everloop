import { Demand } from './demand';
import { Collector } from './designs/collector';
import type { Design } from './designs/design';
import { Pods } from './designs/pods';
import { Slip } from './designs/slip';
import { Tail } from './designs/tail';
import { Trains } from './designs/trains';
import { Meter } from './meter';
import { mod } from './motion';
import { PHYSICAL, type Params, type Physical } from './params';
import { rng } from './rng';
import { Routes } from './routes';
import type { DesignId, Notice, Rider, Traveller, VehicleView } from './types';

export const DT = 0.5;

/** Runs one design. People arrive from t = 0; vehicles are already circulating by then. */
export class Engine {
  t: number;
  readonly S: number;
  readonly L: number;
  readonly lanes: number[];
  readonly phys: Physical;
  meter = new Meter();
  finished: Rider[] = [];
  travellers: Rider[] = [];
  spawned = 0;
  /** People on platforms, by lane then global station, first in line first. */
  readonly queues: Rider[][][];
  readonly routes: Routes;
  private design: Design;
  private demand: Demand;
  private pending: { t: number; make: () => void }[] = [];
  private bursts = 0;
  private extraId = 1e9;
  private seen?: { at: number; tick: number; views: VehicleView[] };

  constructor(readonly id: DesignId, readonly p: Params) {
    this.S = p.world.stations;
    this.L = this.S * p.world.spacing;
    this.lanes = p.world.twoWay ? [0, 1] : [0];
    this.phys = PHYSICAL[p.scale];
    this.queues = this.lanes.map(() => Array.from({ length: this.S }, () => []));
    this.demand = new Demand(p);
    this.design =
      id === 'collector' ? new Collector(this) : id === 'slip' && p.slip.front ? new Slip(this) : id === 'slip' || id === 'sleeve' ? new Tail(this, id) : id === 'pods' ? new Pods(this) : new Trains(this, id);
    this.routes = new Routes(this.S, this.design.links());
    if (!this.routes.complete) throw new Error(`${id}: some trips are impossible with these settings`);
    this.t = -Math.ceil(this.design.warmup / DT) * DT;
    while (this.t < 0) this.tick();
  }

  /** Station number along a lane <-> global station number. The same formula works both ways. */
  station(lane: number, k: number) {
    return lane === 0 ? mod(k, this.S) : mod(-k, this.S);
  }
  queueAt(lane: number, k: number) {
    return this.queues[lane][this.station(lane, k)];
  }

  advanceTo(t: number) {
    while (this.t + DT <= t + 1e-9) this.tick();
  }

  private tick() {
    this.t = Math.round((this.t + DT) / DT) * DT;
    if (this.t >= 0) {
      for (const s of this.demand.until(this.t)) this.spawn(s.origin, s.dest, s.size, s.party, s.t);
      while (this.pending.length && this.pending[0].t <= this.t) this.pending.shift()!.make();
    }
    this.meter.power(this.phys.stationKW * this.S + this.design.power, DT);
    this.design.step(this.t);
  }

  private spawn(origin: number, dest: number, size: number, party: number, t0: number, vip: Traveller | null = null, burst = false) {
    for (let i = 0; i < size; i++) {
      const r: Rider = {
        id: party * 4 + i, party, size, origin, dest, t0, tEnd: 0, state: 'platform', lane: 0, station: origin,
        alightK: 0, hops: 0, since: t0, wait: 0, detour: false, seat: 0, targetM: 0, walkUntil: 0, walkDir: 0, walkTime: 1, burst, vip,
      };
      this.spawned++;
      this.enqueue(r, false);
      if (vip) this.travellers.push(r);
    }
  }

  /** A crowd turns up at one station over about a minute. */
  addBurst(station: number, people: number, at = this.t) {
    const rand = rng(this.p.seed * 31 + 1000 + this.bursts++);
    for (let i = 0; i < people; i++) {
      const dest = mod(station + 1 + Math.floor(rand() * (this.S - 1)), this.S);
      const t = at + rand() * 60;
      const party = this.extraId++;
      this.pending.push({ t, make: () => this.spawn(station, dest, 1, party, t, null, true) });
    }
    this.pending.sort((a, b) => a.t - b.t);
  }

  addTraveller(v: Traveller) {
    if (v.origin !== v.dest) this.spawn(v.origin, v.dest, 1, this.extraId++, this.t, v);
  }

  private enqueue(r: Rider, front: boolean) {
    const leg = this.routes.next(r.station, r.dest, r.party);
    r.lane = leg.lane;
    r.hops = leg.hops;
    r.alightK = mod(this.station(leg.lane, r.station) + leg.hops, this.S);
    r.state = 'platform';
    r.since = front ? this.t : r.t0;
    const q = this.queues[r.lane][r.station];
    if (front) q.unshift(r);
    else q.push(r);
  }

  /** The rider has been taken off the queue and is getting in. */
  board(r: Rider) {
    r.state = 'aboard';
  }

  /** Their vehicle is setting off. Waiting ends here, not on boarding, so sitting still counts. */
  depart(r: Rider) {
    if (r.since === Infinity) return;
    r.wait += this.t - r.since;
    r.since = Infinity;
  }

  /** The rider has stepped out at station k of a lane: finished, or on to the next leg. */
  arrive(r: Rider, lane: number, k: number) {
    r.station = this.station(lane, k);
    if (r.station === r.dest) {
      r.state = 'done';
      r.tEnd = this.t;
      this.finished.push(r);
    } else {
      r.detour = true;
      this.enqueue(r, true);
    }
  }

  /**
   * Someone aboard can't get off at station k after all. Picks the next stop that gets them there
   * soonest, and returns how many stops past k it is.
   */
  replan(r: Rider, lane: number, k: number, hopTime: number, allowed: (h: number) => boolean = () => true): number {
    let best = 0;
    let least = Infinity;
    for (let h = 1; h <= this.S; h++) {
      if (!allowed(h)) continue;
      const cost = h * hopTime + this.routes.cost(this.station(lane, k + h), r.dest);
      if (cost < least) [least, best] = [cost, h];
    }
    r.alightK = mod(k + best, this.S);
    r.detour = true;
    return best;
  }

  /** Several drawings ask for the same moment, and a long line has thousands of vehicles, so the last answer is kept. */
  vehicles(t = this.t): VehicleView[] {
    if (this.seen?.at !== t || this.seen.tick !== this.t) this.seen = { at: t, tick: this.t, views: this.design.vehicles(t) };
    return this.seen.views;
  }
  get notices(): Notice[] {
    return this.design.notices;
  }
  get waiting() {
    let n = 0;
    for (const lane of this.queues) for (const q of lane) n += q.length;
    return n;
  }
  get fleet() {
    return this.design.fleet;
  }
  get siding() {
    return this.design.siding;
  }
  get tracks() {
    return this.design.tracks;
  }
  /** Core trains or carriers passing any point, per hour each way. */
  get frequency() {
    return this.design.frequency;
  }
}
