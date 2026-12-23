import type { Engine } from '../sim/engine';
import type { VehicleView } from '../sim/types';
import { drawTraveller, isRailCar, LINGER, jitter, prepare, spot, type Theme, waitedLong } from './shared';

/** The whole line from above. Vehicles are drawn larger than life; close-up is the true-scale view. */
export function drawLoop(canvas: HTMLCanvasElement, e: Engine, t: number, th: Theme, names: string[] | null) {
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
  const share = Math.min(1, e.tracks.side / Math.max(1e-9, e.tracks.main));
  if (share > 0) {
    ctx.globalAlpha = 0.7;
    for (const ln of e.lanes)
      for (let i = 0; i < S; i++) {
        const a = (i / S) * 2 * Math.PI - Math.PI / 2;
        const half = (share * Math.PI) / S;
        ctx.beginPath();
        ctx.arc(cx, cy, radius(ln, 1), a - half, a + half);
        ctx.stroke();
      }
    ctx.globalAlpha = 1;
  }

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
  const docks = e.fleet.docks / e.lanes.length;
  const pitch = docks ? Math.max(5 * k, Math.min(big ? 4 : 2.6, (0.85 * 2 * Math.PI * R) / docks)) : 0;
  const place = (v: VehicleView): { len: number; s: number } => {
    if (v.kind === 'carrier') return { len: (v.len / 5) * pitch, s: v.s };
    if (v.kind === 'pod') return { len: Math.max(1.4, pitch - (big ? 0.8 : 0.4)), s: v.s - v.ex * (pitch / k - 5) };
    const len = Math.max(v.len * k, big ? 26 : 10);
    return { len, s: v.s - v.ex * ((len + 1) / k - v.len) };
  };
  const later: (() => void)[] = [];
  for (const v of views) {
    const { len, s } = place(v);
    const centre = s - len / k / 2;
    const [x, y] = at(v.lane, centre, Math.min(v.side, 2));
    ctx.save();
    ctx.translate(x, y);
    // Local x points the way the vehicle travels.
    ctx.rotate(angle(v.lane, centre) + (v.lane === 0 ? Math.PI / 2 : -Math.PI / 2));
    if (v.kind === 'carrier') {
      ctx.fillStyle = th.line;
      ctx.fillRect(-len / 2, -1, len, 2);
    } else if (v.kind === 'pod') {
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
