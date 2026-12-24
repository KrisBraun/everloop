import type { Engine } from '../engine';
import { DT } from '../engine';
import { trainDrag } from '../meter';
import { mod, runPos, runTime } from '../motion';
import type { SkipParams, TrainParams } from '../params';
import { RIDER_KG } from '../params';
import { Car, type Link, type Notice, type VehicleView } from '../types';
import type { Design } from './design';

interface Stop { k: number; arrive: number; depart: number; next: number }
interface Train { lane: number; offset: number; stops: Stop[]; serves: Set<number>; cars: Car[]; at: number }

/** The ordinary subway, and the version where each train skips one station in N. */
export class Trains implements Design {
  warmup = 0;
  power: number;
  notices: Notice[] = [];
  fleet;
  tracks;
  frequency: number;
  readonly lap: number;
  private trains: Train[] = [];
  private skip: number;
  private q: TrainParams;
  private count: number;
  private stopped: number;

  constructor(private e: Engine, id: 'subway' | 'skip') {
    const q = (this.q = e.p[id]);
    const { S } = e;
    const { accel: a, spacing } = e.p.world;
    this.skip = id === 'skip' ? (e.p.skip as SkipParams).skipOneIn : 0;
    const types = this.skip || 1;

    // Which stations each kind of train serves, by global number, so both platforms match.
    const serves = (type: number, st: number) => !this.skip || st % this.skip !== type;
    const stopsOf = (lane: number, type: number) => Array.from({ length: S }, (_, k) => k).filter((k) => serves(type, e.station(lane, k)));
    const run = (ks: number[], i: number) => runTime((mod(ks[(i + 1) % ks.length] - ks[i] - 1, S) + 1) * spacing, q.speed, a);
    const natural = (ks: number[]) => ks.reduce((sum, _, i) => sum + q.dwell + run(ks, i), 0);
    const all = e.lanes.map((lane) => Array.from({ length: types }, (_, ty) => stopsOf(lane, ty)));
    // Every train keeps the same lap time; those with fewer stops wait a little longer at each.
    this.lap = Math.max(...all.flat().map(natural));

    const len = q.cars * e.phys.carLen;
    this.stopped = q.dwell + q.speed / a;
    const gap = this.stopped * (this.skip ? 2 : 1) + len / q.speed + 15;
    const most = Math.max(types, Math.floor(this.lap / gap / types) * types);
    let n = Math.max(types, Math.round(q.trains / types) * types);
    if (n > most) {
      n = most;
      this.notices.push({ kind: 'limit', field: 'trains', text: `Trains would run into each other. Only ${n} fit each way.` });
    } else if (n !== q.trains)
      this.notices.push({ kind: 'info', field: 'trains', text: `Running ${n} trains, so that each skipping pattern gets an equal share.` });
    this.count = n;

    e.lanes.forEach((lane, li) => {
      for (let i = 0; i < n; i++) {
        const ks = all[li][i % types];
        const pad = (this.lap - natural(ks)) / ks.length;
        let clock = 0;
        const stops = ks.map((k, j) => {
          const arrive = clock;
          const depart = arrive + q.dwell + pad;
          clock = depart + run(ks, j);
          return { k, arrive, depart, next: ks[(j + 1) % ks.length] };
        });
        // Line trains up by when they would reach station 0's position, so gaps stay even.
        const lead = ks[0] * (this.lap / S);
        this.trains.push({ lane, offset: (this.lap * i) / n - lead, stops, serves: new Set(ks), cars: Array.from({ length: q.cars }, () => new Car(q.carCap)), at: -1 });
      }
    });

    const both = e.lanes.length;
    this.fleet = { cars: n * q.cars * both, pods: 0, docks: 0, berths: 0, coreTrains: n * both };
    this.tracks = { main: (e.L / 1000) * both, side: 0, junctions: 0 };
    this.power = this.fleet.cars * e.phys.carKW;
    this.frequency = (3600 * n) / this.lap;
  }

  links(): Link[] {
    const { S } = this.e;
    const { spacing, accel } = this.e.p.world;
    const stopShare = this.skip ? 1 - 1 / this.skip : 1;
    const wait = this.lap / this.count / 2 / (this.skip ? 1 - 2 / this.skip : 1);
    return this.e.lanes.flatMap((lane) =>
      Array.from({ length: S - 1 }, (_, i) => {
        const h = i + 1;
        return { lane, hops: h, time: wait + (h * spacing) / this.q.speed + this.q.speed / accel + (h - 1) * stopShare * this.stopped };
      }),
    );
  }

  private phase(tr: Train, t: number) {
    return mod(t + tr.offset, this.lap);
  }
  private stopIndex(tr: Train, ph: number) {
    let i = tr.stops.length - 1;
    while (i > 0 && tr.stops[i].arrive > ph) i--;
    return i;
  }

  step(t: number) {
    for (const tr of this.trains) {
      const ph = this.phase(tr, t);
      const i = this.stopIndex(tr, ph);
      const stop = tr.stops[i];
      if (ph < stop.depart) {
        if (tr.at !== i) for (const c of tr.cars) c.budget = 0;
        tr.at = i;
        this.exchange(tr, stop);
      } else if (tr.at >= 0) {
        this.leave(tr, tr.stops[tr.at]);
        tr.at = -1;
      }
    }
  }

  private exchange(tr: Train, stop: Stop) {
    const { e } = this;
    for (const car of tr.cars) {
      car.budget = Math.min(car.budget + e.phys.doorFlow * DT, 10);
      // Straight over the seats: copying the list each time is slow, and leaving only empties one.
      for (const r of car.seats) {
        if (car.budget < 1) break;
        if (r?.alightK !== stop.k) continue;
        car.budget--;
        car.remove(r);
        e.arrive(r, tr.lane, stop.k);
      }
    }
    const line = e.queueAt(tr.lane, stop.k);
    if (!line.length) return;
    const { serves } = tr;
    for (let i = 0; i < line.length; ) {
      const open = tr.cars.filter((c) => !c.full && c.budget >= 1);
      if (!open.length) break;
      const r = line[i];
      if (!serves.has(r.alightK)) {
        i++;
        continue;
      }
      line.splice(i, 1);
      const car = open.reduce((a, b) => (b.n < a.n ? b : a));
      car.budget--;
      e.board(r);
      car.add(r);
    }
  }

  private leave(tr: Train, stop: Stop) {
    const { e, q } = this;
    const { serves } = tr;
    let people = 0;
    for (const car of tr.cars)
      for (const r of car.people()) {
        people++;
        e.depart(r);
        // Didn't make it to the door in time.
        if (r.alightK === stop.k) e.replan(r, tr.lane, stop.k, this.lap / e.S, (h) => serves.has(mod(stop.k + h, e.S)));
      }
    const kg = q.cars * e.phys.carTare + people * RIDER_KG;
    const d = (mod(stop.next - stop.k - 1, e.S) + 1) * e.p.world.spacing;
    e.meter.hop(kg, trainDrag(q.cars, e.phys.carLen), q.speed, e.p.world.accel, d);
    e.meter.carKm += (q.cars * d) / 1000;
  }

  vehicles(t: number): VehicleView[] {
    const { e, q } = this;
    const { spacing, accel } = e.p.world;
    const len = e.phys.carLen;
    return this.trains.flatMap((tr, n) => {
      const ph = this.phase(tr, t);
      const stop = tr.stops[this.stopIndex(tr, ph)];
      const d = (mod(stop.next - stop.k - 1, e.S) + 1) * spacing;
      const s = stop.k * spacing + runPos(d, q.speed, accel, ph - stop.depart);
      // The middle of the train stops at the middle of the platform.
      return tr.cars.map((car, c) => ({
        id: `t${n}.${c}`, group: `${tr.lane}.${n}`, kind: 'train' as const, lane: tr.lane, s: s + (len * q.cars) / 2 - c * len, len,
        side: 0, ex: c - (q.cars - 1) / 2, car, moving: ph > stop.depart,
      }));
    });
  }
}
