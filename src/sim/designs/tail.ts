import { DT, type Engine } from '../engine';
import { trainDrag } from '../meter';
import { mod } from '../motion';
import { RIDER_KG, WALL, WALK_FLOW } from '../params';
import { RAMP, sideAt, type Siding } from '../siding';
import { Car, type Link, type Notice, type Rider, type VehicleView } from '../types';
import type { Design, Fleet, Tracks } from './design';
import { coreTrains } from './nonstop';

/** A station car in use: leaves station m, docks at the back of the train, stops at station m + 1. */
interface Run { id: number; m: number; t0: number; car: Car; through: Rider[] }
interface Waiting { id: number; car: Car; through: number }
interface Aboard { r: Rider; car: Car }
interface Train {
  lane: number;
  i: number;
  core: Car[];
  /** People in the main cars, by the station they get off at. */
  bound: Aboard[][];
  nextLaunch: number;
  /** The run that is docked, or will dock next, is the one that left this station. */
  stop: number;
  runs: Run[];
  gate: number;
  outTurn: boolean;
  /** Sleeve only: one aisle for each direction, and what each aisle and row of doors can still pass this tick. */
  inn: Car;
  out: Car;
  flow: { inn: number; out: number; doorsIn: number; doorsOut: number };
}

const TURN = 25; // seconds a station car needs to empty and refill
const GAP = 10; // metres behind the train when the station car gets up to speed
const LATCH = 1; // seconds to open up after docking, and again to close
const LEAST = 8; // docking for less than this isn't worth it

/**
 * The main train never stops. Each station's car joins at the back and is dropped at the next station.
 * - Slip train: people pass both ways through one opening in the end of the car.
 * - Sleeve train: a narrow car slides inside the last section, which has a one-way aisle down each side.
 */
export class Tail implements Design {
  warmup: number;
  power: number;
  notices: Notice[] = [];
  fleet: Fleet;
  tracks: Tracks;
  siding: Siding;
  frequency: number;
  /** Seconds the way through is open at each docking. */
  readonly open: number;
  /** People who can pass at each docking: both ways together for one opening, each way for a sleeve. */
  readonly passes: number;
  readonly speed: number;
  readonly closing: number;
  private sleeve: boolean;
  private K: number;
  private n: number;
  private len: number;
  private gap: number;
  private closeTime: number;
  private brake: number; // metres to stop
  private stationCap: number;
  private aisleFlow = 0;
  private width: number;
  private trains: Train[];
  private waiting: Waiting[][][];
  private ids = 0;

  constructor(private e: Engine, id: 'slip' | 'sleeve') {
    const { slip, sleeve } = e.p;
    const q = e.p[id];
    const { accel: a, spacing } = e.p.world;
    this.sleeve = id === 'sleeve';
    this.K = q.cars;
    const len = (this.len = e.phys.carLen);

    // Close the gap by running a little faster than the train, then easing off.
    const gap = (this.gap = GAP + (this.sleeve ? len : 0));
    const u = (this.closing = Math.min(q.dock, Math.sqrt(gap * a)));
    this.closeTime = gap / u + u / a;
    // Launching, closing up, docking and braking must all fit between two stations.
    const busy = this.closeTime + LEAST + 2 * LATCH;
    const most = Math.floor((a / 2) * (Math.sqrt(busy * busy + (4 * (spacing - gap)) / a) - busy) * 10) / 10;
    const v = (this.speed = Math.min(q.speed, most));
    if (v < q.speed)
      this.notices.push({ kind: 'limit', field: 'speed', text: `Stations are too close for ${q.speed} m/s: the car must join and drop off between two stations. Running at ${v} m/s.` });
    this.brake = (v * v) / 2 / a;
    this.open = (spacing - 2 * this.brake - gap) / v - this.closeTime - 2 * LATCH;

    const lap = e.L / v;
    const n = (this.n = coreTrains(lap, q.trains, TURN + v / a + (this.K * len) / v, this.notices));
    const headway = lap / n;
    this.frequency = 3600 / headway;

    let aisleCap = 0;
    if (this.sleeve) {
      this.stationCap = Math.max(4, Math.floor((sleeve.carWidth - WALL) * len * e.phys.crowd));
      this.width = sleeve.carWidth + 2 * sleeve.aisle + 2 * WALL;
      this.aisleFlow = sleeve.aisle * WALK_FLOW;
      aisleCap = Math.max(2, Math.floor(sleeve.aisle * len * e.phys.crowd * 0.75)); // people on the move need more room
      this.passes = Math.floor(Math.min(sleeve.doors * this.open, this.aisleFlow * (spacing / v), aisleCap + this.aisleFlow * this.open));
    } else {
      this.stationCap = slip.tailCap;
      this.width = e.phys.width;
      this.passes = Math.floor(slip.gangway * this.open);
    }

    this.waiting = e.lanes.map(() => Array.from({ length: e.S }, () => []));
    this.warmup = lap + (2 * spacing) / v + (2 * v) / a;
    this.trains = e.lanes.flatMap((lane) =>
      Array.from({ length: n }, (_, i): Train => {
        const tr: Train = {
          lane, i, core: Array.from({ length: this.K }, () => new Car(q.carCap)), bound: Array.from({ length: e.S }, () => []),
          nextLaunch: 0, stop: 0, runs: [], gate: 0, outTurn: true, inn: new Car(aisleCap), out: new Car(aisleCap),
          flow: { inn: 0, out: 0, doorsIn: 0, doorsOut: 0 },
        };
        let m = Math.floor((this.rear(tr, -this.warmup) + this.brake - gap) / spacing) + 1;
        while (this.launchTime(tr, m) <= -this.warmup) m++;
        tr.nextLaunch = tr.stop = m;
        return tr;
      }),
    );

    const both = e.lanes.length;
    const siding = Math.min(spacing, 2 * this.brake + 2 * len) / 1000;
    this.fleet = {
      cars: (n * this.K + e.S + n) * both, pods: 0, docks: 0, berths: 0, coreTrains: n * both, sleeves: this.sleeve ? n * both : 0,
    };
    this.tracks = {
      main: (e.L / 1000) * both, side: siding * e.S * both, junctions: 2 * e.S * both,
      wider: Math.max(0, this.width - e.phys.width), innerRails: this.sleeve,
    };

    // The switch out comes once the released car has dropped clear of the train, or out of the sleeve.
    const free = this.sleeve ? Math.sqrt((2 * len) / a) : 1.5;
    const start = Math.min(-5, v * free - 0.5 * a * free * free - this.brake);
    const ramp = Math.max(5, Math.min(RAMP, -start - len - 2));
    // The switch in comes once the back of the passing train is ahead of the station car.
    const clear = Math.max(0, v - Math.sqrt(2 * a * GAP)) ** 2 / 2 / a;
    this.siding = { start, end: clear + ramp, ramp, brake: this.brake };
    this.power = (this.fleet.cars + this.fleet.sleeves!) * e.phys.carKW;
  }

  /** Back of the last main car, which is where a docked car's front sits. */
  private rear(tr: Train, t: number) {
    return this.speed * t + (tr.i * this.e.L) / this.n - this.K * this.len;
  }
  private when(tr: Train, metres: number) {
    return (metres + this.K * this.len - (tr.i * this.e.L) / this.n) / this.speed;
  }
  private launchTime(tr: Train, m: number) {
    return this.when(tr, m * this.e.p.world.spacing - this.brake + this.gap);
  }
  private releaseTime(tr: Train, m: number) {
    return this.when(tr, (m + 1) * this.e.p.world.spacing - this.brake);
  }

  links(): Link[] {
    const { S, p } = this.e;
    const wait = 1800 / this.frequency;
    return this.e.lanes.flatMap((lane) =>
      Array.from({ length: S - 1 }, (_, i) => ({ lane, hops: i + 1, time: wait + ((i + 1) * p.world.spacing) / this.speed + this.speed / p.world.accel })),
    );
  }

  step(t: number) {
    const { e, speed: v } = this;
    const { spacing, accel } = e.p.world;
    const ramp = v / accel;
    const { carTare, carLen } = e.phys;
    const sections = this.K + (this.sleeve ? 1 : 0);

    for (const tr of this.trains) {
      while (this.launchTime(tr, tr.nextLaunch) <= t) {
        const m = tr.nextLaunch++;
        const next = this.waiting[tr.lane][mod(m, e.S)].shift() ?? (t < 0 ? { id: this.ids++, car: new Car(this.stationCap) } : null);
        if (!next) continue;
        const people = next.car.people();
        for (const r of people) {
          r.walkDir = 0;
          e.depart(r);
        }
        const k = mod(m + 1, e.S);
        tr.runs.push({ id: next.id, m, t0: this.launchTime(tr, m), car: next.car, through: people.filter((r) => r.alightK !== k) });
        // A narrow car is lighter, but not in proportion: it still needs motors, brakes and couplers.
        const tare = carTare * (this.sleeve ? 0.4 + (0.6 * e.p.sleeve.carWidth) / e.phys.width : 1);
        e.meter.hop(tare + people.length * RIDER_KG, 0, v, accel, spacing);
        e.meter.run(0, trainDrag(1, carLen), v, this.brake); // both ramps, at half the full drag on average
        e.meter.carKm += spacing / 1000;
      }

      while (this.releaseTime(tr, tr.stop) <= t) this.missed(tr, mod(++tr.stop, e.S));

      if (this.sleeve) this.aisles(tr);
      const run = tr.runs.find((x) => x.m === tr.stop);
      if (run && t >= run.t0 + ramp + this.closeTime + LATCH && t < this.releaseTime(tr, run.m) - LATCH) {
        if (this.sleeve) this.doors(tr, run);
        else this.opening(tr, run);
      } else tr.gate = tr.flow.doorsIn = tr.flow.doorsOut = 0;

      const aboard = tr.core.reduce((s, c) => s + c.n, tr.inn.n + tr.out.n);
      e.meter.run(sections * carTare + aboard * RIDER_KG, (trainDrag(this.K + 1, carLen) * this.width) / e.phys.width, v, v * DT);
      e.meter.carKm += (sections * v * DT) / 1000;

      const first = tr.runs[0];
      if (first && t >= this.releaseTime(tr, first.m) + ramp) {
        tr.runs.shift();
        first.car.budget = 0;
        this.waiting[tr.lane][mod(first.m + 1, e.S)].push({ id: first.id, car: first.car, through: 0 });
      }
    }
    const due = new Map(this.trains.map((tr) => [tr.lane * e.S + mod(tr.nextLaunch, e.S), tr]));
    for (const lane of e.lanes) for (let k = 0; k < e.S; k++) this.platform(lane, k, due.get(lane * e.S + k));
  }

  /** The car for station k has gone. Anyone still aboard who wanted it needs another plan. */
  private missed(tr: Train, k: number) {
    const { e } = this;
    const hop = e.p.world.spacing / this.speed;
    // Those already in the aisle stay put for the next car.
    for (const r of tr.inn.people()) e.replan(r, tr.lane, k, hop, (h) => h === 1);
    for (const x of tr.bound[k].splice(0)) {
      e.replan(x.r, tr.lane, k, hop);
      tr.bound[x.r.alightK].push(x);
    }
  }

  private room(tr: Train) {
    return tr.core.reduce((x, c) => (c.n < x.n ? c : x));
  }
  private settle(tr: Train, r: Rider, car: Car) {
    car.add(r);
    tr.bound[r.alightK].push({ r, car });
  }

  /** One opening shared by both directions, taking turns while both have people waiting. */
  private opening(tr: Train, run: Run) {
    const leaving = tr.bound[mod(run.m + 1, this.e.S)];
    tr.gate = Math.min(tr.gate + this.e.p.slip.gangway * DT, 6);
    while (tr.gate >= 1 && (leaving.length || run.through.length)) {
      const room = this.room(tr);
      const canLeave = leaving.length > 0 && !run.car.full;
      const canEnter = run.through.length > 0 && !room.full;
      if (canLeave && (!canEnter || tr.outTurn)) {
        const a = leaving.shift()!;
        a.car.remove(a.r);
        run.car.add(a.r);
        tr.gate--;
        tr.outTurn = false;
      } else if (canEnter) {
        const b = run.through.shift()!;
        run.car.remove(b);
        this.settle(tr, b, room);
        tr.gate--;
        tr.outTurn = true;
      } else if (leaving.length && run.through.length && tr.gate >= 2) {
        // Both full: two people squeeze past each other.
        const a = leaving.shift()!;
        const b = run.through.shift()!;
        a.car.remove(a.r);
        run.car.remove(b);
        run.car.add(a.r);
        this.settle(tr, b, a.car);
        tr.gate -= 2;
      } else break;
    }
  }

  /** People walk along the aisles whether or not a car is docked. */
  private aisles(tr: Train) {
    const add = this.aisleFlow * DT;
    const f = tr.flow;
    f.inn = Math.min(f.inn + add, 3);
    f.out = Math.min(f.out + add, 3);
    const next = tr.bound[mod(tr.stop + 1, this.e.S)];
    while (f.inn >= 1 && next.length && !tr.inn.full) {
      const a = next.shift()!;
      a.car.remove(a.r);
      tr.inn.add(a.r);
      f.inn--;
    }
    if (tr.out.n && f.out >= 1)
      for (const r of tr.out.people()) {
        const room = this.room(tr);
        if (f.out < 1 || room.full) break;
        tr.out.remove(r);
        this.settle(tr, r, room);
        f.out--;
      }
  }
  /** While docked, one side's doors let people in and the other side's let people out. */
  private doors(tr: Train, run: Run) {
    const f = tr.flow;
    const add = this.e.p.sleeve.doors * DT;
    f.doorsIn = Math.min(f.doorsIn + add, 12);
    f.doorsOut = Math.min(f.doorsOut + add, 12);
    while (f.doorsOut >= 1 && run.through.length && !tr.out.full) {
      const b = run.through.shift()!;
      run.car.remove(b);
      tr.out.add(b);
      f.doorsOut--;
    }
    if (tr.inn.n)
      for (const r of tr.inn.people()) {
        if (f.doorsIn < 1 || run.car.full) break;
        tr.inn.remove(r);
        run.car.add(r);
        f.doorsIn--;
      }
  }

  private platform(lane: number, k: number, due?: Train) {
    const { e } = this;
    this.waiting[lane][k].forEach((w, place) => {
      const { car } = w;
      car.budget = Math.min(car.budget + e.phys.doorFlow * DT, 10);
      for (const r of car.people()) {
        if (car.budget < 1) break;
        if (r.walkDir === 1) continue; // boarded here, waiting to leave
        car.budget--;
        car.remove(r);
        e.arrive(r, lane, k);
      }
      if (place > 0) return;
      // Staff let on only as many as can get through to the train in time. People going one stop
      // stay in the car, so they don't count.
      let most = this.passes;
      if (!this.sleeve) most = Math.max(Math.floor(most / 2), due ? most - due.bound[mod(k + 1, e.S)].length : 0);
      const line = e.queueAt(lane, k);
      for (let i = 0; i < Math.min(line.length, 80) && !car.full && car.budget >= 1; ) {
        const through = line[i].hops > 1;
        if (through && w.through >= most) {
          i++;
          continue;
        }
        const r = line.splice(i, 1)[0];
        if (through) w.through++;
        car.budget--;
        e.board(r);
        r.walkDir = 1;
        car.add(r);
      }
    });
  }

  /** Metres from its first station, for a run of the given age. */
  private along(tr: Train, run: Run, t: number): number {
    const { accel: a, spacing } = this.e.p.world;
    const { speed: v, closing: u } = this;
    const age = t - run.t0;
    const end = this.releaseTime(tr, run.m) + v / a;
    if (t >= end) return spacing;
    if (t >= end - v / a) return spacing - 0.5 * a * (end - t) ** 2;
    if (age <= (v + u) / a) return 0.5 * a * Math.max(0, age) ** 2;
    const rear = this.rear(tr, t) - run.m * spacing;
    const left = v / a + this.closeTime - age; // until docked
    if (left <= 0) return rear;
    return left <= u / a ? rear - 0.5 * a * left * left : rear - (u * u) / 2 / a - u * (left - u / a);
  }

  vehicles(t: number): VehicleView[] {
    const { e, len, K } = this;
    const { spacing } = e.p.world;
    const kind = this.sleeve ? 'sleeve' : 'slip';
    const out: VehicleView[] = [];
    // How the parts of a sleeve section sit side by side, as shares of an ordinary car's width.
    const w0 = e.phys.width;
    const { carWidth, aisle } = e.p.sleeve;
    const tall = this.sleeve ? carWidth / w0 : 1;
    const off = (carWidth / 2 + WALL + aisle / 2) / w0;

    // Places are counted from the back of the train, where the station cars come and go.
    for (const tr of this.trains) {
      const group = `${tr.lane}.${tr.i}`;
      const rear = this.rear(tr, t);
      tr.core.forEach((car, c) =>
        out.push({ id: `c${group}.${c}`, group, kind: 'train', lane: tr.lane, s: rear + (K - c) * len, len, side: 0, ex: c - K, car, moving: true }),
      );
      if (this.sleeve) {
        const part = { group, lane: tr.lane, s: rear, len, side: 0, ex: 0, moving: true };
        out.push({ ...part, id: `v${group}`, kind: 'shell', car: null, tall: this.width / w0 });
        out.push({ ...part, id: `i${group}`, kind: 'aisle', car: tr.inn, tall: aisle / w0, off: -off });
        out.push({ ...part, id: `o${group}`, kind: 'aisle', car: tr.out, tall: aisle / w0, off });
      }
      for (const run of tr.runs) {
        const via = { from: run.m * spacing, to: (run.m + 1) * spacing };
        const s = via.from + this.along(tr, run, t);
        out.push({
          id: `k${run.id}`, kind, lane: tr.lane, len, car: run.car, moving: true, tall,
          s, via, side: sideAt(this.siding, via, s), ex: 0,
        });
      }
    }
    this.waiting.forEach((stations, lane) =>
      stations.forEach((list, k) =>
        list.forEach(({ id, car }, place) =>
          out.push({ id: `k${id}`, kind, lane, len, car, moving: false, tall, s: k * spacing - place * (len + 2), side: 1, ex: place, via: { from: k * spacing, to: k * spacing } }),
        ),
      ),
    );
    return out;
  }
}
