import { DT, type Engine } from '../engine';
import { trainDrag } from '../meter';
import { mod, runPos, runTime } from '../motion';
import { RIDER_KG } from '../params';
import { Car, type Link, type Notice, type Rider, type VehicleView } from '../types';
import type { Design } from './design';
import { coreSpeed, coreTrains } from './nonstop';

/** One collector trip: leaves station m, docks alongside the train, stops at station m + reach. */
interface Run { id: number; lane: number; train: number; m: number; t0: number; car: Car }
interface Waiting { id: number; car: Car }

const TURN = 25; // seconds a collector needs at a station to empty and refill

/** Core trains never stop. Collector cars run alongside so people can cross over. */
export class Collector implements Design {
  warmup: number;
  power: number;
  notices: Notice[] = [];
  fleet;
  tracks;
  frequency: number;
  /** How many stations ahead a collector runs. */
  readonly reach: number;
  readonly dockTime: number;
  private v: number;
  private n: number;
  private trainLen: number;
  private runs: Run[] = [];
  private core: Car[][][]; // lane, train, car
  private waiting: Waiting[][][]; // lane, station k
  private nextM: number[][];
  private ids = 0;

  constructor(private e: Engine) {
    const q = e.p.collector;
    const { accel: a, spacing } = e.p.world;
    const v = (this.v = coreSpeed(e, q.speed, this.notices));
    let reach = 1;
    while ((reach * spacing) / v - v / a < q.minDock && reach < e.S - 1) reach++;
    this.reach = reach;
    this.dockTime = (reach * spacing) / v - v / a;
    if (this.dockTime < q.minDock)
      this.notices.push({ kind: 'limit', field: 'minDock', text: `The loop is too short to dock for ${q.minDock} s. Docking for ${Math.round(this.dockTime)} s.` });
    if (reach > 1)
      this.notices.push({
        kind: 'tight', field: 'speed', need: q.minDock, have: Math.max(0, spacing / v - v / a),
        text: `A collector can't dock long enough between neighbouring stations, so each runs ${reach} stations ahead and needs ${reach} side tracks. Neighbouring stations aren't linked directly.`,
      });

    this.trainLen = q.cars * e.phys.carLen;
    const lap = e.L / v;
    this.n = coreTrains(lap, q.trains, TURN + this.trainLen / v + 10, this.notices);
    const headway = lap / this.n;
    const runs = runTime(reach * spacing, v, a);

    this.core = e.lanes.map(() => Array.from({ length: this.n }, () => Array.from({ length: q.cars }, () => new Car(q.carCap))));
    // Collectors are added as first needed during warm-up; after that the fleet is fixed.
    this.waiting = e.lanes.map(() => Array.from({ length: e.S }, () => []));
    this.warmup = lap + runs;
    this.nextM = e.lanes.map(() => Array.from({ length: this.n }, (_, i) => {
      let m = 0;
      while (this.leaveTime(i, m) > -this.warmup) m--;
      return m + 1;
    }));

    const both = e.lanes.length;
    const collectors = (e.S + this.n * reach) * both; // one waiting everywhere, plus those alongside trains
    this.fleet = { cars: this.n * q.cars * both + collectors, pods: 0, docks: 0, berths: 0, coreTrains: this.n * both };
    this.tracks = { main: (e.L / 1000) * both, side: (e.L / 1000) * both * reach, junctions: 0 };
    this.power = this.fleet.cars * e.phys.carKW;
    this.frequency = 3600 / headway;
  }

  /** With several collectors alongside at once, each gets its own part of the train. */
  private berthOffset(m: number) {
    return (mod(m, this.reach) * this.trainLen) / this.reach;
  }
  private front(train: number, t: number) {
    return this.v * t + (train * this.e.L) / this.n;
  }
  /** When the collector for this train must leave station m to match its speed at the right spot. */
  private leaveTime(train: number, m: number) {
    const { spacing, accel } = this.e.p.world;
    const ramp = (this.v * this.v) / 2 / accel;
    return (m * spacing - ramp + this.berthOffset(m) - (train * this.e.L) / this.n) / this.v;
  }

  links(): Link[] {
    const { S, p } = this.e;
    const wait = 1800 / this.frequency;
    const out: Link[] = [];
    for (const lane of this.e.lanes)
      for (let h = this.reach; h < S; h++) out.push({ lane, hops: h, time: wait + (h * p.world.spacing) / this.v + this.v / p.world.accel });
    return out;
  }

  step(t: number) {
    const { e, v } = this;
    const { spacing, accel } = e.p.world;
    const ramp = v / accel;
    const flow = (e.p.collector.dockFlow * DT) / this.reach;

    e.lanes.forEach((lane, li) => {
      for (let i = 0; i < this.n; i++) {
        while (this.leaveTime(i, this.nextM[li][i]) <= t) {
          const m = this.nextM[li][i]++;
          const next = this.waiting[li][mod(m, e.S)].shift() ?? (t < 0 ? { id: this.ids++, car: new Car(e.p.collector.collectorCap) } : null);
          if (!next) continue;
          this.runs.push({ id: next.id, lane, train: i, m, t0: this.leaveTime(i, m), car: next.car });
          next.car.budget = 0;
          for (const r of next.car.people()) {
            r.walkDir = 0;
            e.depart(r);
          }
          const kg = e.phys.carTare + next.car.n * RIDER_KG;
          e.meter.hop(kg, trainDrag(1, e.phys.carLen) / 2, v, accel, this.reach * spacing);
          e.meter.carKm += (this.reach * spacing) / 1000;
        }
        const people = this.core[li][i].reduce((n, c) => n + c.n, 0);
        const { cars } = e.p.collector;
        e.meter.run(cars * e.phys.carTare + people * RIDER_KG, trainDrag(cars, e.phys.carLen), v, v * DT);
        e.meter.carKm += (cars * v * DT) / 1000;
      }

      for (let k = 0; k < e.S; k++) this.platform(li, k);
    });

    const total = 2 * ramp + this.dockTime;
    this.runs = this.runs.filter((run) => {
      const age = t - run.t0;
      const k = mod(run.m + this.reach, e.S);
      const li = run.lane;
      if (age >= ramp && age < ramp + this.dockTime) this.cross(run, k, flow);
      else if (age >= ramp + this.dockTime && age - DT < ramp + this.dockTime) {
        for (const car of this.core[li][run.train])
          for (const r of car.people()) if (r.alightK === k) e.replan(r, li, k, spacing / v);
      }
      if (age < total) return true;
      run.car.budget = 0;
      this.waiting[li][k].push({ id: run.id, car: run.car });
      return false;
    });
  }

  private platform(li: number, k: number) {
    const { e } = this;
    const here = this.waiting[li][k];
    here.forEach(({ car }, place) => {
      car.budget = Math.min(car.budget + e.phys.doorFlow * DT, 10);
      for (const r of car.people()) {
        if (car.budget < 1) break;
        if (r.walkDir === 1) continue; // boarded here, waiting to leave
        car.budget--;
        car.remove(r);
        e.arrive(r, li, k);
      }
      if (place > 0) return;
      const line = e.queueAt(li, k);
      while (line.length && !car.full && car.budget >= 1) {
        const r = line.shift()!;
        car.budget--;
        e.board(r);
        r.walkDir = 1;
        car.add(r);
      }
    });
  }

  /** People cross both ways while the collector and train run side by side. */
  private cross(run: Run, k: number, flow: number) {
    const cars = this.core[run.lane][run.train];
    const col = run.car;
    col.budget = Math.min(col.budget + flow, 8);
    if (col.budget < 1) return;
    const out: { r: Rider; car: Car }[] = [];
    for (const car of cars) for (const r of car.seats) if (r?.alightK === k) out.push({ r, car });
    const inn = col.seats.filter((r): r is Rider => r !== null && r.alightK !== k);
    while (col.budget >= 1 && (out.length || inn.length)) {
      const a = out[0];
      const b = inn[0];
      const room = cars.reduce((x, c) => (c.n < x.n ? c : x));
      const takeA = a && (!col.full || !!b);
      const takeB = b && (!room.full || !!a);
      if (!takeA && !takeB) break;
      if (takeA) {
        out.shift();
        a.car.remove(a.r);
      }
      if (takeB) {
        inn.shift();
        col.remove(b);
      }
      if (takeA) {
        a.r.walkDir = 0;
        col.add(a.r);
      }
      if (takeB) (room.full && a ? a.car : room).add(b);
      col.budget--;
    }
  }

  vehicles(t: number): VehicleView[] {
    const { e, v } = this;
    const { spacing, accel } = e.p.world;
    const len = e.phys.carLen;
    const out: VehicleView[] = [];
    e.lanes.forEach((lane, li) => {
      this.core[li].forEach((cars, i) =>
        cars.forEach((car, c) =>
          out.push({ id: `c${li}.${i}.${c}`, group: `${li}.${i}`, kind: 'train', lane, s: this.front(i, t) - c * len, len, side: 0, ex: c, car, moving: true }),
        ),
      );
      this.waiting[li].forEach((list, k) =>
        list.forEach(({ id, car }, place) =>
          out.push({ id: `k${id}`, kind: 'collector', lane, s: k * spacing - place * (len + 2), len, side: 1, ex: place, car, moving: false }),
        ),
      );
    });
    for (const run of this.runs)
      out.push({
        id: `k${run.id}`, kind: 'collector', lane: run.lane, len, side: 1, ex: 0, car: run.car, moving: true,
        s: run.m * spacing + runPos(this.reach * spacing, v, accel, t - run.t0),
      });
    return out;
  }
}
