import type { Engine } from '../sim/engine';
import { glide, sideAt, sidingAt, type Siding } from '../sim/siding';
import type { VehicleView } from '../sim/types';
import { drawCity } from './city';
import { drawTraveller, isRailCar, LINGER, jitter, prepare, spot, type Theme, waitedLong } from './shared';

/** The whole line from above. Vehicles are drawn larger than life; close-up is the true-scale view. */
export function drawLoop(canvas: HTMLCanvasElement, e: Engine, t: number, th: Theme, names: string[] | null) {
  if (e.p.scale === 'city') return drawCity(canvas, e, t, th, names);
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, w, h } = c;
  const big = names !== null;
  const cx = w / 2;
  const cy = h / 2;
  const R = big ? Math.min(Math.min(w, h) * 0.3, w / 2 - 92) : Math.min(w, h) * 0.31;
  const lane = big ? 9 : 5; // centre of each main track from the middle ring
  const side = big ? 13 : 7.5; // one step sideways
  const body = big ? 11 : 6;
  const colour = th.design[e.id];
  const { L, S } = e;
  const k = (2 * Math.PI * R) / L; // pixels per metre

  const angle = (ln: number, s: number) => (ln === 0 ? 1 : -1) * ((s / L) * 2 * Math.PI) - Math.PI / 2;
  const radius = (ln: number, sd: number) => (ln === 0 ? R + lane + sd * side : R - lane - sd * side);
  const at = (ln: number, s: number, sd: number): [number, number] => {
    const a = angle(ln, s);
    const r = radius(ln, sd);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };

  // Tracks.
  ctx.strokeStyle = th.line;
  ctx.lineWidth = big ? 1.5 : 1;
  for (const ln of e.lanes) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius(ln, 0), 0, Math.PI * 2);
    ctx.stroke();
  }
  // Vehicles are drawn longer than life, so the side tracks have to be too.
  const docks = e.fleet.docks / e.lanes.length;
  const pitch = docks ? Math.max(5 * k, Math.min(big ? 4 : 2.6, (0.85 * 2 * Math.PI * R) / docks)) : 0;
  const carLen = Math.max(e.phys.carLen * k, big ? 18 : 7);
  let g: Siding | undefined;
  if (e.siding) {
    const real = e.siding;
    const ramp = Math.max(real.ramp * k, big ? 8 : 4);
    const before = Math.max(docks ? 6 * pitch : carLen / 2 + 1, (-real.start - real.ramp) * k);
    const after = (real.end - real.ramp) * k + (docks ? 0 : carLen / 2);
    g = { start: -(before + ramp) / k, end: (after + ramp) / k, ramp: ramp / k, brake: real.brake };
  }
  ctx.globalAlpha = 0.7;
  for (const ln of e.lanes) {
    if (!g && e.tracks.side >= e.tracks.main) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius(ln, 1), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (g)
      for (let i = 0; i < S; i++) {
        ctx.beginPath();
        for (let n = 0; n <= 40; n++) {
          const x = g.start + (n / 40) * (g.end - g.start);
          ctx.lineTo(...at(ln, i * e.p.world.spacing + x, sidingAt(g, x)));
        }
        ctx.stroke();
      }
  }
  ctx.globalAlpha = 1;

  // Platform crowds: one dot per person, piling up away from the track.
  const dot = big ? 2.8 : 2.1;
  const step = dot + (big ? 1.2 : 0.8);
  const start = e.id === 'pods' ? 3 : e.id === 'collector' || e.id === 'slip' || e.id === 'sleeve' ? 2 : 1;
  const arc = (2 * Math.PI * R) / S;
  let innerExtra = 0;
  for (const ln of e.lanes) {
    const edge = radius(ln, start);
    // Inner crowds are narrower, as they converge on the middle.
    const across = Math.max(4, Math.floor(Math.min(arc * 0.5, (big ? 40 : 24) * (ln === 0 ? 1 : 0.65)) / step));
    const room = ln === 0 ? Math.min(w, h) / 2 - edge - (big ? 38 : 13) : edge - (across * step * S) / 6 - 4;
    const rows = Math.max(2, Math.floor(room / step));
    for (let st = 0; st < S; st++) {
      const q = e.queues[ln][st];
      const a = (st / S) * 2 * Math.PI - Math.PI / 2;
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      const sign = ln === 0 ? 1 : -1;
      const shown = Math.min(q.length, rows * across);
      for (let i = 0; i < shown; i++) {
        const row = Math.floor(i / across);
        const col = (i % across) - (across - 1) / 2;
        const r = edge + sign * row * step;
        const p = q[i];
        if (p.vip) continue;
        const x = cx + r * ux - uy * col * step + jitter(p.id, 1) * 1.2;
        const y = cy + r * uy + ux * col * step + jitter(p.id, 2) * 1.2;
        ctx.fillStyle = waitedLong(p, t) ? th.alert : th.ink;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
      }
      ctx.globalAlpha = 1;
      if (ln === 1) innerExtra += q.length - shown;
      else if (q.length > shown) {
        // Beyond the pile at the top and bottom of the loop, underneath it at the sides.
        const beside = Math.abs(ux) > 0.6;
        const r = edge + (rows * step) / (beside ? 2 : 1) + (beside ? 0 : 6);
        const drop = beside ? (across * step) / 2 + 8 : 0;
        label(ctx, `+${(q.length - shown).toLocaleString()}`, Math.min(w - 16, Math.max(16, cx + r * ux)), cy + r * uy + drop, th.alert, big ? 12 : 10, '600');
      }
      for (const p of q)
        if (p.vip) {
          const r = edge + sign * step * 2;
          drawTraveller(ctx, th, p.vip, cx + r * ux, cy + r * uy, big ? 8 : 5.5);
        }
    }
  }

  if (innerExtra) label(ctx, `+${innerExtra.toLocaleString()}`, cx, cy, th.alert, big ? 14 : 12, '600');

  // Vehicles.
  const views = e.vehicles(t).filter((v) => v.side < 3);
  /** Drawn length in pixels, front in metres along the lane, and the stations whose side tracks it uses. */
  const place = (v: VehicleView): { len: number; s: number; lane: number; via?: VehicleView['via'] } => {
    const lane = v.lane;
    if (v.kind === 'carrier') return { len: (v.len / 5) * pitch, s: v.s, lane };
    const pod = v.kind === 'pod';
    const len = pod ? Math.max(1.4, pitch - (big ? 0.8 : 0.4)) : Math.max(v.len * k, carLen);
    const extra = pod ? pitch / k - 5 : (len + 1) / k - v.len; // metres added per place in the train
    // Where there are side tracks, a stretched car stays centred on the real one, so it stops in the middle of them.
    const shift = g && !pod ? (len / k - v.len) / 2 : 0;
    if (v.glide) {
      const { from, to, ex } = v.glide;
      const brake = g!.brake;
      const seen = v.glide.at - ex * extra;
      if (v.moving || seen < to + brake) return { len, s: glide(from, to, seen, brake) + shift, lane: v.glide.lane, via: v.glide.via };
    }
    return { len, s: v.s - v.ex * extra + shift, lane, via: v.via };
  };
  const later: (() => void)[] = [];
  for (const v of views) {
    const { len, s, lane: ln, via } = place(v);
    if (v.kind === 'carrier') {
      // Long enough that it has to bend with the track.
      const [a0, a1] = [angle(ln, s - len / k), angle(ln, s)];
      ctx.beginPath();
      ctx.arc(cx, cy, radius(ln, v.side), Math.min(a0, a1), Math.max(a0, a1));
      ctx.strokeStyle = th.line;
      ctx.lineWidth = 2;
      ctx.stroke();
      continue;
    }
    // Both ends sit on the rails.
    const end = (m: number) => at(ln, m, g && via ? sideAt(g, via, m) : Math.min(v.side, 2));
    const [fx, fy] = end(s);
    const [rx, ry] = end(s - len / k);
    const [x, y] = [(fx + rx) / 2, (fy + ry) / 2];
    ctx.save();
    ctx.translate(x, y);
    // Local x points the way the vehicle travels.
    ctx.rotate(Math.atan2(fy - ry, fx - rx));
    if (v.kind === 'pod') {
      const tall = big ? 5 : 3;
      ctx.globalAlpha = v.car!.n ? 1 : 0.3;
      ctx.fillStyle = colour;
      ctx.fillRect(-len / 2, -tall / 2, len, tall);
    } else if (isRailCar(v)) {
      const car = v.car;
      const thick = body * (v.tall ?? 1);
      ctx.fillStyle = th.surface;
      ctx.fillRect(-len / 2, -thick / 2, len, thick);
      ctx.fillStyle = colour;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(-len / 2, -thick / 2, len, thick);
      ctx.globalAlpha = 1;
      if (!car) {
        // The sleeve itself holds nobody; its aisles are shown in the close-up.
      } else if (big && car.cap <= 60) {
        // Room to draw everyone.
        const cols = Math.ceil(Math.sqrt((car.cap * len) / thick));
        const rows = Math.ceil(car.cap / cols);
        ctx.fillStyle = th.ink;
        car.seats.forEach((p, i) => {
          if (!p) return;
          const c = spot(i, car.cap);
          ctx.fillRect(-len / 2 + (((c % cols) + 0.5) * len) / cols - 0.9, -thick / 2 + ((Math.floor(c / cols) + 0.5) * thick) / rows - 0.9, 1.8, 1.8);
        });
      } else ctx.fillRect(-len / 2, -thick / 2, (len * car.n) / car.cap, thick);
    }
    ctx.restore();
    if (e.travellers.length && v.car?.n)
      for (const p of v.car.seats) if (p?.vip) later.push(() => drawTraveller(ctx, th, p.vip!, x, y, big ? 8 : 5.5));
  }
  later.forEach((f) => f());

  for (const p of e.travellers) {
    if (p.state !== 'done' || t - p.tEnd > LINGER) continue;
    const [x, y] = at(0, (p.dest / S) * L, start + 1);
    ctx.globalAlpha = 1 - (t - p.tEnd) / LINGER;
    drawTraveller(ctx, th, p.vip!, x, y, big ? 9 : 6.5);
    ctx.globalAlpha = 1;
  }

  if (names)
    for (let st = 0; st < S; st++) {
      const a = (st / S) * 2 * Math.PI - Math.PI / 2;
      const r = Math.min(w, h) / 2 - 10;
      ctx.textAlign = Math.abs(Math.cos(a)) < 0.2 ? 'center' : Math.cos(a) > 0 ? 'left' : 'right';
      const text = names[st];
      ctx.font = '500 12px system-ui, sans-serif';
      const width = ctx.measureText(text).width;
      let x = cx + r * Math.cos(a);
      if (ctx.textAlign === 'left') x = Math.min(x, w - width - 2);
      if (ctx.textAlign === 'right') x = Math.max(x, width + 2);
      ctx.fillStyle = th.soft;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, cy + r * Math.sin(a));
    }
}

export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string, size = 12, weight = '500') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}
