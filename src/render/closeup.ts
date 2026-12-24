import type { Engine } from '../sim/engine';
import { mod } from '../sim/motion';
import { sideAt, sidingAt } from '../sim/siding';
import type { Rider, VehicleView } from '../sim/types';
import { label } from './loop';
import { drawTraveller, jitter, LINGER, prepare, spot, type Theme, waitedLong } from './shared';

export type Camera = { kind: 'train' } | { kind: 'station'; station: number } | { kind: 'traveller'; key: string };

interface Seen { box: string; x: number; y: number; ox: number; oy: number; frame: number }

/** A stretch of the line unrolled at true scale. Remembers positions so people glide, not jump. */
export class Closeup {
  private seen = new Map<number, Seen>();
  private centre: number | null = null;
  private slide = 0;
  private frame = 0;
  private followed: string | null = null;

  reset() {
    this.seen.clear();
    this.centre = null;
    this.slide = 0;
    this.followed = null;
  }

  private target(e: Engine, views: VehicleView[], camera: Camera): number {
    const spacing = e.p.world.spacing;
    if (camera.kind === 'station') return camera.station * spacing;
    if (camera.kind === 'traveller') {
      const p = [...e.travellers].reverse().find((r) => r.vip!.key === camera.key);
      if (p?.state === 'aboard') {
        const v = views.find((x) => x.car?.seats.includes(p));
        if (v) return this.x(v, v.s - v.len / 2);
      }
      return (p ? (p.state === 'done' ? p.dest : p.station) : 0) * spacing;
    }
    const core = views.filter((v) => v.group === '0.0' && v.side < 0.5);
    const cars = core.length ? core : views.filter((v) => v.group === '0.0');
    if (!cars.length) return 0;
    const first = cars[0].s;
    return first + cars.reduce((sum, v) => sum + (mod(v.s - first + e.L / 2, e.L) - e.L / 2) - v.len / 2, 0) / cars.length;
  }

  /** Position on the unrolled line: the return track runs the other way. */
  private x(v: { lane: number }, s: number) {
    return v.lane === 0 ? s : -s;
  }

  draw(canvas: HTMLCanvasElement, e: Engine, t: number, th: Theme, camera: Camera, span: number, names: string[], dt: number) {
    const c = prepare(canvas);
    if (!c) return;
    const { ctx, w, h } = c;
    this.frame++;
    const views = e.vehicles(t);
    const wrap = (d: number) => mod(d + e.L / 2, e.L) - e.L / 2;
    const px = w / span;
    const fade = Math.exp(-dt * 5);

    // Follow smoothly: when the target jumps (a car joins, or a new target), glide to it.
    const target = this.target(e, views, camera);
    const key = JSON.stringify(camera);
    if (this.centre !== null) {
      const jump = wrap(target - this.centre);
      const steady = 40 * Math.max(dt, 0.02) * 60; // fastest honest movement at top playback speed
      if (this.followed !== key || Math.abs(jump) > steady) this.slide -= jump;
    }
    this.followed = key;
    this.centre = target;
    this.slide = Math.abs(this.slide) > span * 2 ? 0 : this.slide * fade;
    const cam = target + this.slide;
    const X = (g: number) => w / 2 + wrap(g - cam) * px;

    const mid = h / 2;
    const step = Math.min(34, h / 9.5);
    const tall = Math.min(28, step * 0.82);
    const Y = (lane: number, side: number) => mid + (lane === 0 ? -1 : 1) * (step * (e.id === 'sleeve' ? 0.8 : 0.65) + side * step);
    const colour = th.design[e.id];
    const S = e.S;
    const spacing = e.p.world.spacing;

    // Tracks. Station side tracks come from the same shape the vehicles follow.
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 2;
    const rail = (x0: number, x1: number, y: number) => {
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();
    };
    const share = Math.min(1, e.tracks.side / Math.max(1e-9, e.tracks.main));
    const g = e.siding;
    for (const lane of e.lanes) {
      rail(0, w, Y(lane, 0));
      if (share >= 1 && !g) rail(0, w, Y(lane, 1));
      if (!g) continue;
      for (let i = 0; i < S; i++) {
        const x0 = X(this.x({ lane }, i * spacing));
        const way = lane === 0 ? px : -px;
        const ends = [x0 + g.start * way, x0 + g.end * way];
        if (Math.max(...ends) < 0 || Math.min(...ends) > w) continue;
        ctx.beginPath();
        for (let n = 0; n <= 16; n++) ctx.lineTo(x0 + (g.start + (n / 16) * g.ramp) * way, Y(lane, sidingAt(g, g.start + (n / 16) * g.ramp)));
        for (let n = 16; n >= 0; n--) ctx.lineTo(x0 + (g.end - (n / 16) * g.ramp) * way, Y(lane, sidingAt(g, g.end - (n / 16) * g.ramp)));
        ctx.stroke();
      }
    }

    const now: { r: Rider; x: number; y: number; size: number; box: string }[] = [];
    const vips: { r: Rider; x: number; y: number }[] = [];

    // Platforms and the people on them.
    const parkedRows = e.id === 'pods' ? 2.7 : e.id === 'collector' || e.id === 'slip' || e.id === 'sleeve' ? 1.75 : 0.85;
    const plat = Math.max(70, e.phys.carLen * 4) * px;
    for (let st = 0; st < S; st++) {
      const x = X(st * spacing);
      if (x < -plat * 2 || x > w + plat * 2) continue;
      for (const lane of e.lanes) {
        const sign = lane === 0 ? -1 : 1;
        const y0 = Y(lane, parkedRows);
        ctx.fillStyle = th.plane;
        const depth = lane === 0 ? y0 - 20 : h - y0 - 4;
        ctx.beginPath();
        ctx.roundRect(x - plat / 2, lane === 0 ? 20 : y0, plat, Math.max(6, depth), 4);
        ctx.fill();
        const gap = 4.6;
        const cols = Math.max(4, Math.floor((plat - 8) / gap));
        const rows = Math.max(2, Math.floor((depth - 6) / gap));
        const q = e.queues[lane][st];
        const n = Math.min(q.length, cols * rows);
        for (let i = 0; i < n; i++) {
          // Fill from the middle outward along the edge, so a crowd spreads like a crowd.
          const c0 = i % cols;
          const off = (c0 % 2 ? 1 : -1) * Math.ceil(c0 / 2);
          now.push({ r: q[i], x: x + off * gap + jitter(q[i].id, 1) * 1.8, y: y0 + sign * (5 + Math.floor(i / cols) * gap) + jitter(q[i].id, 2) * 1.8, size: 3, box: `q${lane}.${st}` });
        }
        if (q.length > n) label(ctx, `+${(q.length - n).toLocaleString()} more`, x + plat / 2 + 34, y0 + sign * depth * 0.5, th.alert, 12, '600');
      }
      label(ctx, names[st], x, 10, th.ink, 12, '600');
    }

    // Vehicles and the people in them.
    for (const v of views) {
      if (v.side > 3.5) continue; // the rest of the pod park
      const a = X(this.x(v, v.s));
      const b = X(this.x(v, v.s - v.len));
      const x0 = Math.min(a, b);
      const len = v.len * px;
      if (Math.abs(a - b) > len + 5) continue; // straddles the far side of the loop
      if (x0 > w + 40 || x0 + len < -40) continue;
      // Both ends sit on the rails, so a car on a switch turns. Rows of pods beyond the side track are closer together.
      const row = v.kind === 'pod' && v.side > 1 ? 1 + (v.side - 1) * 0.7 : v.side;
      const end = (s: number) => Y(v.lane, g && v.via ? sideAt(g, v.via, s) : row) + (v.off ?? 0) * tall;
      const [ya, yb] = [end(v.s), end(v.s - v.len)];
      const y = (ya + yb) / 2;
      const tilt = Math.atan((ya - yb) / (a - b));
      const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
      const mx = (a + b) / 2;
      if (v.kind === 'carrier') {
        ctx.fillStyle = th.soft;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x0, y - 2, len, 4);
        ctx.globalAlpha = 1;
        continue;
      }
      const high = v.kind === 'pod' ? Math.min(tall, 15) : tall * (v.tall ?? 1);
      ctx.save();
      ctx.translate(mx, y);
      ctx.rotate(tilt);
      ctx.translate(-mx, -y);
      ctx.fillStyle = th.surface;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x0 + 0.5, y - high / 2, Math.max(2, len - 1), high, Math.min(4, len / 4));
      ctx.fill();
      ctx.globalAlpha = v.car?.n && v.kind !== 'aisle' ? 0.22 : 0.06;
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.globalAlpha = v.kind === 'pod' && !v.car?.n ? 0.4 : 1;
      if (v.kind !== 'aisle') ctx.stroke();
      ctx.restore();
      if (!v.car?.n) continue;
      const cap = v.car!.cap;
      const cols = Math.max(1, Math.ceil(Math.sqrt((cap * len) / high)));
      const rows = Math.ceil(cap / cols);
      const dx = (len - 5) / cols;
      const dy = (high - 4) / rows;
      const size = Math.max(1, Math.min(3.6, Math.min(dx, dy) * 0.75));
      v.car!.seats.forEach((r, i) => {
        if (!r) return;
        const c = spot(i, cap);
        let x = x0 + 2.5 + ((c % cols) + 0.5) * dx;
        if (v.kind === 'slip' && r.walkUntil > t) {
          const left = Math.min(1, (r.walkUntil - t) / r.walkTime);
          x += left * len * r.walkDir * (v.lane === 0 ? 1 : -1);
        }
        // Turn each person's place with the car.
        const dxm = x - mx;
        const dym = 2 - high / 2 + (Math.floor(c / cols) + 0.5) * dy;
        now.push({ r, x: mx + dxm * cos - dym * sin, y: y + dxm * sin + dym * cos, size, box: v.kind === 'slip' ? `s${v.lane}` : v.id });
      });
    }

    // Draw people, easing them across whenever they change vehicle or platform.
    for (const p of now) {
      const was = this.seen.get(p.r.id);
      let ox = 0;
      let oy = 0;
      if (was && was.frame === this.frame - 1) {
        [ox, oy] = [was.ox * fade, was.oy * fade];
        if (was.box !== p.box) [ox, oy] = [was.x - p.x, was.y - p.y];
        if (Math.abs(ox) > 160) ox = oy = 0;
      }
      const x = p.x + ox;
      const y = p.y + oy;
      this.seen.set(p.r.id, { box: p.box, x, y, ox, oy, frame: this.frame });
      if (p.r.vip) {
        vips.push({ r: p.r, x, y });
        continue;
      }
      ctx.fillStyle = waitedLong(p.r, t) && p.r.state === 'platform' ? th.alert : th.ink;
      ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
    }
    if (this.frame % 120 === 0) for (const [id, s] of this.seen) if (s.frame < this.frame - 1) this.seen.delete(id);

    for (const { r, x, y } of vips) {
      drawTraveller(ctx, th, r.vip!, x, y, 8);
      label(ctx, r.vip!.name, x, y - 15, th.ink, 12, '600');
    }
    for (const r of e.travellers) {
      if (r.state !== 'done' || t - r.tEnd > LINGER) continue;
      const x = X(r.dest * spacing);
      if (x < 0 || x > w) continue;
      const y = Y(r.lane, parkedRows) + (r.lane === 0 ? -14 : 14);
      drawTraveller(ctx, th, r.vip!, x, y, 9);
      label(ctx, `${r.vip!.name} has arrived`, x, y - 16, th.ink, 12, '600');
    }

    // Scale bar.
    const metres = span > 900 ? 200 : span > 400 ? 100 : 50;
    ctx.strokeStyle = th.soft;
    ctx.lineWidth = 1.5;
    rail(w - 12 - metres * px, w - 12, h - 10);
    ctx.textAlign = 'right';
    ctx.font = '500 11px system-ui, sans-serif';
    ctx.fillStyle = th.soft;
    ctx.fillText(`${metres} m`, w - 12, h - 19);
  }
}
