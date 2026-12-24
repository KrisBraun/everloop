import { DT, type Engine } from '../engine';
import { trainDrag } from '../meter';
import { mod, runPos, runTime } from '../motion';
import { RIDER_KG } from '../params';
import { RAMP, sideAt, type Siding } from '../siding';
import { Car, type Link, type Notice, type Rider, type VehicleView } from '../types';
import type { Design } from './design';
import { coreSpeed, coreTrains } from './nonstop';

/** A car in use. `m` counts launches of its train; it leaves station m and stops at station m + C. `gate` is how many people can still pass through the opening behind it. */
interface Running { id: number; m: number; t0: number; car: Car; gate: number }
/** One train: its cars are replaced one by one, front to back, as it goes round. */
interface Wave { lane: number; n: number; next: number; cars: Running[] }

const TURN = 25;

/** The original slip train: each station launches a car onto the front of the passing train; the rear car drops off to stop. */
export class Slip implements Design {
  warmup: number;
  power: number;
  notices: Notice[] = [];
  fleet;
  tracks;
  siding: Siding;
  frequency: number;
  private v: number;
  private C: number;
  private len: number;
  /** Seconds between launches at successive stations. A little under spacing / speed, as each car joins one length further on. */
  private beat: number;
  private headway: number;
  private waves: Wave[];
  private waiting: { id: number; car: Car; last?: { w: Wave; m: number; t0: number } }[][][];
  private ids = 0;
  /** Cars where nobody is willing to swap places, this tick. */
  private refused = new Set<number>();

  constructor(private e: Engine) {
    const q = e.p.slip;
    const { accel: a, spacing } = e.p.world;
    const v = (this.v = coreSpeed(e, q.speed, this.notices));
    const C = (this.C = Math.min(q.frontCars, e.S - 1));
    const len = (this.len = e.phys.carLen);
    this.beat = (spacing - len) / v;
    const lap = this.beat * e.S;
    const n = coreTrains(lap, q.trains, (C * len) / v + v / a + TURN, this.notices);
    this.headway = lap / n;
    if (!this.canRide(1))
      this.notices.push({
        kind: 'tight', field: q.speed > 20 ? 'speed' : 'frontCars', need: this.walkNeeded(1), have: Math.max(0, this.walkWindow(1)),
        text: `There isn't time to walk to the rear car before the next station. Riders going one stop have to overshoot and come back.`,
      });

    this.waiting = e.lanes.map(() => Array.from({ length: e.S }, () => []));
    this.warmup = lap + runTime(C * spacing, v, a) + this.headway;
    this.waves = e.lanes.flatMap((lane) =>
      Array.from({ length: n }, (_, i) => ({ lane, n: i, next: Math.ceil((-this.warmup + i * this.headway) / this.beat), cars: [] })),
    );

    const both = e.lanes.length;
    this.fleet = { cars: (n * C + e.S) * both, pods: 0, docks: 0, berths: 0, coreTrains: n * both };
    const siding = Math.min(spacing, (v * v) / a + 2 * len) / 1000;
    this.tracks = { main: (e.L / 1000) * both, side: siding * e.S * both, junctions: 2 * e.S * both };
    // Off once the car has dropped clear of the train; back on just before the train catches up from behind.
    const brake = (v * v) / 2 / a;
    const start = Math.min(-5, 1.5 * v - brake);
    const end = Math.max(len, brake - len);
    this.siding = { start, end, ramp: Math.max(5, Math.min(RAMP, end, -start - len - 2)), brake };
    this.power = this.fleet.cars * e.phys.carKW;
    this.frequency = 3600 / this.headway;
  }

  /** Seconds between joining the train and the drop-off of the car a rider going h stops needs. */
  private walkWindow(h: number) {
    const { accel, spacing } = this.e.p.world;
    return (h * spacing + (this.C - h) * this.len) / this.v - this.v / accel;
  }
  private walkNeeded(h: number) {
    return (this.C - h) * (this.len / this.e.p.slip.walk + DT);
  }
  private canRide(h: number) {
    return h >= this.C || this.walkWindow(h) >= this.walkNeeded(h);
  }

  links(): Link[] {
    const { S, p } = this.e;
    return this.e.lanes.flatMap((lane) =>
      Array.from({ length: S - 1 }, (_, i) => i + 1)
        .filter((h) => this.canRide(h))
        .map((h) => ({ lane, hops: h, time: this.headway / 2 + (h * p.world.spacing) / this.v + this.v / p.world.accel })),
    );
  }

  step(t: number) {
    const { e, v, C } = this;
    const { spacing, accel } = e.p.world;
    const ramp = v / accel;
    const dropAge = (C * spacing) / v;

    for (const w of this.waves) {
      for (;;) {
        const t0 = w.next * this.beat - w.n * this.headway;
        if (t0 > t) break;
        const m = w.next++;
        const home = this.waiting[w.lane][mod(m, e.S)];
        const ready = home.shift() ?? (t < 0 ? { id: this.ids++, car: new Car(e.p.slip.carCap) } : null);
        if (!ready) continue;
        for (const r of ready.car.people()) {
          r.targetM = m + r.hops - C;
          e.depart(r);
        }
        w.cars.unshift({ id: ready.id, car: ready.car, m, t0, gate: 0 });
        const kg = e.phys.carTare + ready.car.n * RIDER_KG;
        e.meter.hop(kg, trainDrag(C, this.len) / C, v, accel, C * spacing);
        e.meter.carKm += (C * spacing) / 1000;
      }

      const joined = w.cars.filter((c) => t - c.t0 >= ramp && t - c.t0 < dropAge);
      this.refused.clear();
      for (const c of joined) c.gate = Math.min(c.gate + e.p.slip.gangway * DT, 6);
      joined.forEach((c, i) => {
        for (const r of c.car.people()) this.walk(w, r, joined, i, t);
      });

      const last = w.cars[w.cars.length - 1];
      if (last && t - last.t0 >= dropAge + ramp) {
        w.cars.pop();
        last.car.budget = 0;
        for (const r of last.car.people()) r.targetM = NaN; // everyone gets out here
        this.waiting[w.lane][mod(last.m + C, e.S)].push({ id: last.id, car: last.car, last: { w, m: last.m, t0: last.t0 } });
      }
    }
    for (const lane of e.lanes) for (let k = 0; k < e.S; k++) this.platform(lane, k);
  }

  private walk(w: Wave, r: Rider, joined: Running[], i: number, t: number) {
    const { e, C } = this;
    if (r.walkUntil > t) return;
    const here = joined[i];
    if (r.targetM < joined[joined.length - 1].m && r.targetM < here.m) {
      // The car for their stop has already dropped off.
      const passed = r.targetM + C;
      r.targetM += e.replan(r, w.lane, mod(passed, e.S), e.p.world.spacing / this.v);
    }
    if (r.targetM === here.m) return;
    const way = this.wants(r, joined, i);
    const to = way ? joined[i + way] : undefined;
    if (!to) return;
    const gate = way > 0 ? here : to;
    if (gate.gate < (to.car.full ? 2 : 1)) return;
    let other: Rider | undefined;
    if (to.car.full) {
      // Two people can squeeze past each other, if someone there is coming this way or doesn't mind.
      const willing = (q: Rider) => q.walkUntil <= t && (this.wants(q, joined, i + way) === -way || (way < 0 && q.targetM > joined[0].m && i < joined.length - 2));
      // If nobody would swap a moment ago, don't ask the whole car again for everyone behind.
      const asked = to.m * 2 + (way > 0 ? 1 : 0);
      if (this.refused.has(asked)) return;
      for (const q of to.car.seats) if (q && willing(q)) { other = q; break; }
      if (!other) {
        this.refused.add(asked);
        return;
      }
      to.car.remove(other);
    }
    gate.gate -= other ? 2 : 1;
    here.car.remove(r);
    to.car.add(r);
    this.stroll(r, way, t);
    if (other) {
      here.car.add(other);
      this.stroll(other, -way, t);
    }
  }
  /** Which way someone in car i wants to walk: 1 back, -1 forward, 0 to stay. */
  private wants(r: Rider, joined: Running[], i: number) {
    const m = joined[i].m;
    if (r.targetM === m) return 0;
    if (r.targetM < m) return i + 1 < joined.length ? 1 : 0;
    // Their car hasn't joined yet, so there's no hurry until this one is about to drop off.
    return i > 0 && (r.targetM <= joined[0].m || i >= Math.max(1, joined.length - 2)) ? -1 : 0;
  }
  private stroll(r: Rider, way: number, t: number) {
    r.walkDir = way;
    r.walkTime = this.len / this.e.p.slip.walk;
    r.walkUntil = t + r.walkTime;
  }

  private platform(lane: number, k: number) {
    const { e } = this;
    this.waiting[lane][k].forEach(({ car }, place) => {
      car.budget = Math.min(car.budget + e.phys.doorFlow * DT, 10);
      for (const r of car.people()) {
        if (car.budget < 1) break;
        if (!Number.isNaN(r.targetM)) continue; // boarded here, waiting to leave
        car.budget--;
        car.remove(r);
        r.walkUntil = 0;
        e.arrive(r, lane, k);
      }
      if (place > 0) return;
      const line = e.queueAt(lane, k);
      const room = Math.max(1, Math.floor(car.cap * (1 - e.p.slip.spare / 100)));
      while (line.length && car.n < room && car.budget >= 1) {
        const r = line.shift()!;
        car.budget--;
        e.board(r);
        r.targetM = 0;
        car.add(r);
      }
    });
  }

  vehicles(t: number): VehicleView[] {
    const { e, v, C, len } = this;
    const { spacing, accel } = e.p.world;
    const out: VehicleView[] = [];
    // Places from the front: launches of its train since its own, as a smooth count, until it is let go.
    const glide = (w: Wave, m: number, t0: number) => ({
      lane: w.lane, via: { from: m * spacing, to: (m + C) * spacing }, from: m * spacing, to: (m + C) * spacing, at: m * spacing + v * (t - t0) - (v * v) / 2 / accel,
      ex: (Math.min(t, t0 + (C * spacing) / v) + w.n * this.headway) / this.beat - m,
    });
    for (const w of this.waves) {
      for (const c of w.cars) {
        const age = t - c.t0;
        const via = { from: c.m * spacing, to: (c.m + C) * spacing };
        const s = via.from + runPos(C * spacing, v, accel, age);
        const g = glide(w, c.m, c.t0);
        out.push({
          id: `s${c.id}`, group: `${w.lane}.${w.n}`, kind: 'slip', lane: w.lane, len, car: c.car, moving: true,
          s, via, side: sideAt(this.siding, via, s), ex: g.ex, glide: g,
        });
      }
    }
    this.waiting.forEach((stations, lane) =>
      stations.forEach((list, k) =>
        list.forEach(({ id, car, last }, place) =>
          out.push({
            id: `s${id}`, kind: 'slip', lane, len, car, moving: false, s: k * spacing - place * (len + 2), side: 1, ex: place,
            via: { from: k * spacing, to: k * spacing }, glide: last && glide(last.w, last.m, last.t0),
          }),
        ),
      ),
    );
    return out;
  }
}
