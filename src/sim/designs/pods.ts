import { DT, type Engine } from '../engine';
import { mod, runPos } from '../motion';
import { POD, RIDER_KG } from '../params';
import { RAMP, sideAt, type Siding } from '../siding';
import { Car, type Link, type Notice, type Rider, type VehicleView } from '../types';
import type { Design } from './design';
import { coreSpeed } from './nonstop';

interface Pod {
  id: number;
  type: 0 | 1; // two seats or four
  car: Car;
  state: 'parked' | 'berth' | 'moving' | 'queued';
  station: number; // where it is, or where it's going
  lane: number;
  alightK: number;
  // While moving:
  startK: number;
  hops: number;
  t0: number;
  dock: number;
}
interface Berth { pod: Pod | null; job: 'free' | 'unload' | 'load' | 'ready'; until: number }
interface Station { parked: Pod[][]; berths: Berth[]; queued: Pod[] }
interface Carrier { lane: number; c: number; next: number; docks: (Pod | null)[] }

/** Carriers circulate without stopping. Pods launch from stations, ride on a dock, and drop off. */
export class Pods implements Design {
  warmup = 0;
  power: number;
  notices: Notice[] = [];
  fleet;
  tracks;
  siding: Siding;
  frequency: number;
  readonly pods: Pod[] = [];
  private v: number;
  private stations: Station[];
  private carriers: Carrier[] = [];
  private count: number;
  private counts: [number, number];
  private reach: number;
  /** Pods on the move, and how many of each type are on their way to each station or queueing there. */
  private moving = new Set<Pod>();
  private incoming: [number[], number[]];

  constructor(private e: Engine) {
    const q = e.p.pods;
    const { accel: a, spacing } = e.p.world;
    const v = (this.v = coreSpeed(e, q.speed, this.notices));
    this.reach = Math.ceil((v * v) / a / spacing);
    if (this.reach > 1)
      this.notices.push({
        kind: 'tight', field: 'speed', need: v / a, have: spacing / v,
        text: `A pod can't speed up, dock and slow down again between neighbouring stations. Riders going one stop have to overshoot and come back.`,
      });
    const most = Math.max(1, Math.floor(e.L / (q.docks * POD.pitch + 10)));
    this.count = Math.min(q.carriers, most);
    if (this.count < q.carriers)
      this.notices.push({ kind: 'limit', field: 'carriers', text: `The loop is full: only ${most} carriers of this length fit each way.` });

    // Four-person groups need at least some four-seat pods.
    const fours = Math.max(Math.round((q.fleet * q.share4) / 100), e.p.crowd.group3 + e.p.crowd.group4 > 0 ? e.S : 0);
    this.counts = [Math.max(0, q.fleet - fours), fours];
    this.incoming = [new Array(e.S).fill(0), new Array(e.S).fill(0)];
    this.stations = Array.from({ length: e.S }, () => ({
      parked: [[], []], queued: [],
      berths: Array.from({ length: q.berths }, () => ({ pod: null, job: 'free' as const, until: 0 })),
    }));
    for (const type of [0, 1] as const)
      for (let i = 0; i < this.counts[type]; i++) {
        const pod: Pod = { id: this.pods.length, type, car: new Car(type ? 4 : 2), state: 'parked', station: i % e.S, lane: 0, alightK: 0, startK: 0, hops: 0, t0: 0, dock: 0 };
        this.pods.push(pod);
        this.stations[pod.station].parked[type].push(pod);
      }
    for (const lane of e.lanes)
      for (let c = 0; c < this.count; c++) {
        const car: Carrier = { lane, c, next: 0, docks: new Array(q.docks).fill(null) };
        while (this.passTime(car, car.next) <= 0) car.next++;
        this.carriers.push(car);
      }

    const both = e.lanes.length;
    const docks = this.count * q.docks * both;
    this.fleet = { cars: 0, pods: this.pods.length, docks, berths: q.berths * e.S, coreTrains: 0 };
    const siding = Math.min(spacing, (v * v) / a + q.docks * POD.pitch) / 1000;
    this.tracks = { main: (e.L / 1000) * both, side: siding * e.S * both, junctions: 2 * e.S * both };
    // Pods switch across at full speed, level with their docks: all of them before the first has to
    // brake, and none before the last has caught up.
    const brake = (v * v) / 2 / a;
    this.siding = { start: -(brake + q.docks * POD.pitch + RAMP), end: brake + RAMP, ramp: RAMP, brake };
    this.power = this.pods.length * POD.kW + docks * POD.dockKW;
    this.frequency = (3600 * this.count * v) / e.L;
  }

  /** When a carrier is one ramp short of station m: pods for m let go, and pods at m set off to meet it. */
  private passTime(c: Carrier, m: number) {
    const { spacing, accel } = this.e.p.world;
    return (m * spacing - (this.v * this.v) / 2 / accel - (c.c * this.e.L) / this.count) / this.v;
  }

  links(): Link[] {
    const { S, p } = this.e;
    const base = p.pods.load + POD.unload + 1800 / this.frequency + this.v / p.world.accel;
    const out: Link[] = [];
    for (const lane of this.e.lanes) for (let h = this.reach; h < S; h++) out.push({ lane, hops: h, time: base + (h * p.world.spacing) / this.v });
    return out;
  }

  step(t: number) {
    const { e, v } = this;
    const { docks } = e.p.pods;
    for (const c of this.carriers) {
      e.meter.run(docks * POD.dockTare, 4 + 0.05 * docks * POD.pitch, v, v * DT);
      e.meter.dockKm += (docks * v * DT) / 1000;
      while (this.passTime(c, c.next) <= t) this.pass(c, c.next++);
    }
    const done = v / e.p.world.accel;
    const landed: Pod[] = [];
    for (const pod of this.moving) if (t - pod.t0 >= (pod.hops * e.p.world.spacing) / v + done) landed.push(pod);
    for (const pod of landed.sort((a, b) => a.id - b.id)) {
      pod.state = 'queued';
      this.moving.delete(pod);
      this.stations[pod.station].queued.push(pod);
    }
    for (let st = 0; st < e.S; st++) this.work(st, t);
  }

  private pass(c: Carrier, m: number) {
    const { e } = this;
    const k = mod(m, e.S);
    const st = e.station(c.lane, k);
    const t0 = this.passTime(c, m);
    for (let j = 0; j < c.docks.length; j++) if (c.docks[j]?.alightK === k) c.docks[j] = null;

    const free = c.docks.map((d, j) => (d ? -1 : j)).filter((j) => j >= 0);
    const launch = (pod: Pod, hops: number) => {
      const j = free.shift()!;
      c.docks[j] = pod;
      Object.assign(pod, { state: 'moving', lane: c.lane, startK: k, hops, t0, dock: j, alightK: mod(k + hops, e.S), station: e.station(c.lane, k + hops) });
      this.moving.add(pod);
      this.incoming[pod.type][pod.station]++;
      const kg = (pod.type ? POD.tare4 : POD.tare2) + pod.car.n * RIDER_KG;
      const d = hops * e.p.world.spacing;
      e.meter.hop(kg, 0.35, this.v, e.p.world.accel, d);
      e.meter.podKm += d / 1000;
    };

    const here = this.stations[st];
    const ready = here.berths.filter((b) => b.job === 'ready' && b.pod!.lane === c.lane).sort((a, b) => a.until - b.until);
    for (const b of ready) {
      if (!free.length) break;
      const people = b.pod!.car.people();
      launch(b.pod!, people[0].hops);
      people.forEach((r) => e.depart(r));
      Object.assign(b, { pod: null, job: 'free' });
    }
    this.rebalance(c, k, here, free, launch);
  }

  /** Spare pods ride along, empty, to the station that is shortest of them. */
  private rebalance(c: Carrier, k: number, here: Station, free: number[], launch: (p: Pod, h: number) => void) {
    const { e } = this;
    const spare = Math.ceil(c.docks.length / 5); // docks left for riders further on
    const far = e.lanes.length > 1 ? Math.floor(e.S / 2) : e.S - 1;
    for (const type of [1, 0] as const) {
      const keep = Math.max(1, (this.counts[type] / e.S) * 0.4);
      const me = e.station(c.lane, k);
      let give = Math.min(6, here.parked[type].length - Math.ceil(keep));
      if (give <= 0 || free.length <= spare) continue;
      const short = this.stations.map((s, st) => keep - s.parked[type].length - this.incoming[type][st] + this.partiesWaiting(st, type));
      while (give-- > 0 && free.length > spare) {
        let best = 0;
        let most = 0.5;
        for (let h = this.reach; h <= far; h++) {
          const need = short[e.station(c.lane, k + h)];
          if (need > most) [most, best] = [need, h];
        }
        if (!best || short[me] > 0) break;
        short[e.station(c.lane, k + best)]--;
        launch(here.parked[type].shift()!, best);
      }
    }
  }

  private partiesWaiting(st: number, type: number) {
    let n = 0;
    for (const q of this.e.queues)
      for (const r of q[st]) if ((r.size > 2 ? 1 : 0) === type) n += 1 / r.size;
    return n;
  }

  /** Berths at one station: empty arriving pods, then load waiting groups. */
  private work(st: number, t: number) {
    const { e } = this;
    const s = this.stations[st];
    for (const b of s.berths) {
      if (b.job === 'load' && b.until <= t) b.job = 'ready';
      if (b.job === 'unload' && b.until <= t) {
        const pod = b.pod!;
        for (const r of pod.car.people().reverse()) {
          pod.car.remove(r);
          e.arrive(r, pod.lane, pod.alightK);
        }
        this.park(pod, st);
        Object.assign(b, { pod: null, job: 'free' });
      }
      if (b.job !== 'free') continue;
      while (s.queued.length && !s.queued[0].car.n) this.park(this.take(s, st), st);
      const arrived = s.queued.length ? this.take(s, st) : null;
      if (arrived) {
        arrived.state = 'berth';
        Object.assign(b, { pod: arrived, job: 'unload', until: t + POD.unload });
      } else this.load(s, st, b, t);
    }
  }
  /** First pod in the station's queue. */
  private take(s: Station, st: number) {
    const pod = s.queued.shift()!;
    this.incoming[pod.type][st]--;
    return pod;
  }
  private park(pod: Pod, st: number) {
    pod.state = 'parked';
    this.stations[st].parked[pod.type].push(pod);
  }

  private load(s: Station, st: number, b: Berth, t: number) {
    const { e } = this;
    if (!s.parked[0].length && !s.parked[1].length) return;
    if (e.lanes.every((lane) => !e.queues[lane][st].length)) return;
    // Longest-waiting group first, looking a few groups back if there's no pod that fits.
    const heads: { lane: number; group: Rider[] }[] = [];
    for (const lane of e.lanes) {
      const q = e.queues[lane][st];
      for (let i = 0, seen = 0; i < q.length && seen < 6; seen++) {
        let j = i + 1;
        while (j < q.length && q[j].party === q[i].party) j++;
        heads.push({ lane, group: q.slice(i, j) });
        i = j;
      }
    }
    heads.sort((x, y) => x.group[0].since - y.group[0].since);
    for (const { lane, group } of heads) {
      const type = group.length <= 2 && s.parked[0].length ? 0 : s.parked[1].length ? 1 : -1;
      if (type < 0) continue;
      const pod = s.parked[type].shift()!;
      const q = e.queues[lane][st];
      const take = (rs: Rider[]) => {
        q.splice(q.indexOf(rs[0]), rs.length);
        for (const r of rs) {
          e.board(r);
          pod.car.add(r);
        }
      };
      take(group);
      if (e.p.pods.sharing)
        for (let i = 0; i < q.length && !pod.car.full; ) {
          const same = q.slice(i, i + 4).filter((r) => r.party === q[i].party);
          if (q[i].alightK === group[0].alightK && pod.car.n + same.length <= pod.car.cap) take(same);
          else i += same.length;
        }
      Object.assign(pod, { state: 'berth', lane });
      Object.assign(b, { pod, job: 'load', until: t + e.p.pods.load });
      return;
    }
  }

  vehicles(t: number): VehicleView[] {
    const { e, v } = this;
    const { spacing, accel } = e.p.world;
    const out: VehicleView[] = [];
    for (const c of this.carriers)
      out.push({ id: `r${c.lane}.${c.c}`, group: `${c.lane}.${c.c}`, kind: 'carrier', lane: c.lane, s: v * t + (c.c * e.L) / this.count, len: c.docks.length * POD.pitch, side: 0, ex: 0, car: null, moving: true });
    const route = (pod: Pod) => ({ from: pod.startK * spacing, to: (pod.startK + pod.hops) * spacing });
    const glide = (pod: Pod) => {
      if (!pod.hops) return undefined; // hasn't been anywhere yet
      const from = pod.startK * spacing - pod.dock * POD.pitch;
      return { lane: pod.lane, via: route(pod), from, to: from + pod.hops * spacing, at: from + v * (t - pod.t0) - (v * v) / 2 / accel, ex: pod.dock };
    };
    const show = (pod: Pod, lane: number, s: number, side: number, ex: number, via?: VehicleView['via'], moving = false) =>
      out.push({ id: `p${pod.id}`, kind: 'pod', lane: Math.min(lane, e.lanes.length - 1), s, len: POD.len, side, ex, car: pod.car, moving, via, glide: glide(pod) });

    for (const pod of this.pods) {
      if (pod.state !== 'moving') continue;
      const d = pod.hops * spacing;
      const from = pod.startK * spacing - pod.dock * POD.pitch;
      const via = route(pod);
      const x = from + runPos(d, v, accel, t - pod.t0);
      show(pod, pod.lane, x, sideAt(this.siding, via, x), pod.dock, via, true);
    }
    // Berths and parked pods are shared by both platforms; half are drawn on each side.
    this.stations.forEach((s, st) => {
      const at = (lane: number, i: number) => mod(lane === 0 ? st : -st, e.S) * spacing - i * POD.pitch;
      const sides = e.lanes.length;
      s.queued.forEach((pod, i) => show(pod, pod.lane, at(pod.lane, i), 1, i));
      s.berths.forEach((b, i) => b.pod && show(b.pod, i % sides, at(i % sides, Math.floor(i / sides)), 2, Math.floor(i / sides)));
      [...s.parked[0], ...s.parked[1]].forEach((pod, i) => {
        const place = Math.floor(i / sides);
        show(pod, i % sides, at(i % sides, place % 12), 3 + Math.floor(place / 12), place % 12);
      });
    });
    return out;
  }
}
