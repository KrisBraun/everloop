import type { Engine } from '../sim/engine';
import { mod } from '../sim/motion';
import { drawTraveller, LINGER, prepare, type Theme, waitedLong } from './shared';

/** How many people waiting on one platform make a full-length bar. */
export const FULL_BAR = 50;

/** Names at most a dozen stations, evenly spaced, so they never collide. */
export const nameEvery = (stations: number) => Math.max(1, Math.ceil(stations / 12));

/**
 * A long line from above. There is no room for cars and people, so each train is one mark filled by
 * how full it is, each platform's crowd is one bar, and pod carriers darken as their docks fill.
 */
export function drawCity(canvas: HTMLCanvasElement, e: Engine, t: number, th: Theme, names: string[] | null) {
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, w, h } = c;
  const big = names !== null;
  const [cx, cy] = [w / 2, h / 2];
  const size = Math.min(w, h);
  const R = big ? Math.min(size * 0.31, w / 2 - 92) : size * 0.33;
  const lane = big ? 10 : 5;
  const thick = big ? 11 : 5.5;
  const colour = th.design[e.id];
  const { L, S } = e;
  const round = 2 * Math.PI * R;

  const angle = (ln: number, s: number) => (ln === 0 ? 1 : -1) * ((s / L) * 2 * Math.PI) - Math.PI / 2;
  const radius = (ln: number) => (ln === 0 ? R + lane : R - lane);
  const arc = (r: number, a: number, half: number, width: number, style: string, alpha = 1) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, a - half, a + half);
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.globalAlpha = alpha;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  // Tracks, with a tick at every station.
  for (const ln of e.lanes) arc(radius(ln), 0, Math.PI, big ? 1.5 : 1, th.line);
  for (let st = 0; st < S; st++) {
    const a = angle(0, st * e.p.world.spacing);
    ctx.beginPath();
    for (const r of [R - lane * 0.45, R + lane * 0.45]) ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.lineWidth = big ? 2 : 1;
    ctx.strokeStyle = names && st % nameEvery(S) === 0 ? th.soft : th.line;
    ctx.stroke();
  }

  // Crowds: outward for one direction, inward for the other. People who have waited too long come first.
  const vips: (() => void)[] = [];
  const wide = Math.min(big ? 10 : 4.5, (round / S) * 0.55);
  let hidden = 0;
  for (const ln of e.lanes) {
    const sign = ln === 0 ? 1 : -1;
    const edge = radius(ln) + sign * (thick / 2 + (big ? 4 : 2.5));
    const room = ln === 0 ? size / 2 - edge - (big ? 24 : 2) : edge - R * 0.42;
    for (let st = 0; st < S; st++) {
      const q = e.queues[ln][st];
      const a = angle(0, st * e.p.world.spacing);
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      let n = 0;
      let late = 0;
      for (const p of q) {
        if (p.vip) {
          const r = edge + sign * (big ? 12 : 7);
          vips.push(() => drawTraveller(ctx, th, p.vip!, cx + r * ux, cy + r * uy, big ? 8 : 5.5));
          continue;
        }
        n++;
        if (waitedLong(p, t)) late++;
      }
      if (!n) continue;
      hidden += Math.max(0, n - FULL_BAR);
      const reach = Math.max(1, Math.min(1, n / FULL_BAR) * room);
      const red = (late / n) * reach;
      const bar = (from: number, to: number, style: string) => {
        if (to - from < 0.1) return;
        ctx.beginPath();
        for (const d of [from, to]) ctx.lineTo(cx + (edge + sign * d) * ux, cy + (edge + sign * d) * uy);
        ctx.lineWidth = wide;
        ctx.strokeStyle = style;
        ctx.stroke();
      };
      bar(0, red, th.alert);
      bar(red, reach, th.ink);
    }
  }
  if (hidden) {
    ctx.font = `600 ${big ? 14 : 11}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = th.alert;
    ctx.fillText(`+${hidden.toLocaleString()}`, cx, cy);
  }

  // Vehicles.
  const views = e.vehicles(t);
  const perLane = Math.max(1, e.fleet.coreTrains / e.lanes.length);
  const half = Math.min(big ? 8 : 3.6, (round / perLane) * 0.32) / R;
  const trains = new Map<string, { lane: number; front: number; back: number; n: number; cap: number }>();
  const carriers = e.lanes.map((ln) => views.filter((v) => v.kind === 'carrier' && v.lane === ln));
  const used = carriers.map((x) => new Array<number>(x.length).fill(0));
  for (const v of views) {
    const a = angle(v.lane, v.s - v.len / 2);
    if (v.kind === 'pod') {
      if (v.moving && v.side < 0.5 && v.car!.n && carriers[v.lane].length) {
        // Carriers are evenly spaced, so the one a pod rides on is the next whose front is ahead of it.
        const n = carriers[v.lane].length;
        used[v.lane][mod(Math.ceil(((v.s - carriers[v.lane][0].s) * n) / L - 1e-6), n)]++;
      }
    } else if (v.group && v.kind !== 'carrier') {
      const g = trains.get(v.group) ?? { lane: v.lane, front: -Infinity, back: Infinity, n: 0, cap: 0 };
      g.front = Math.max(g.front, v.s);
      g.back = Math.min(g.back, v.s - v.len);
      g.n += v.car?.n ?? 0;
      if (v.kind !== 'aisle') g.cap += v.car?.cap ?? 0;
      trains.set(v.group, g);
    } else if (v.moving && v.side > 0) {
      // A station's car on its way to or from a train.
      const r = radius(v.lane) + (v.lane === 0 ? 1 : -1) * thick * 0.75;
      arc(r, a, (big ? 2.5 : 1.3) / R, big ? 4 : 2.2, colour, 0.75);
    }
    if (v.car?.n && e.travellers.length)
      for (const p of v.car.seats)
        if (p?.vip) vips.push(() => drawTraveller(ctx, th, p.vip!, cx + radius(v.lane) * Math.cos(a), cy + radius(v.lane) * Math.sin(a), big ? 8 : 5.5));
  }
  carriers.forEach((list, i) =>
    list.forEach((v, c) => {
      const load = Math.min(1, used[i][c] / e.p.pods.docks);
      arc(radius(v.lane), angle(v.lane, v.s - v.len / 2), ((v.len / L) * 2 * Math.PI) / 2, thick, colour, 0.15 + 0.85 * load);
    }),
  );
  for (const g of trains.values()) {
    const a = angle(g.lane, (g.front + g.back) / 2);
    const r = radius(g.lane);
    const load = Math.min(1, g.n / Math.max(1, g.cap));
    arc(r, a, half, thick, th.surface);
    arc(r, a, half, thick, colour, 0.28);
    // Filled from the back.
    if (load) arc(r, a - (g.lane === 0 ? 1 : -1) * half * (1 - load), half * load, thick, colour);
  }

  vips.forEach((f) => f());
  for (const p of e.travellers) {
    if (p.state !== 'done' || t - p.tEnd > LINGER) continue;
    const a = angle(0, p.dest * e.p.world.spacing);
    const r = radius(0) + thick + (big ? 8 : 4);
    ctx.globalAlpha = 1 - (t - p.tEnd) / LINGER;
    drawTraveller(ctx, th, p.vip!, cx + r * Math.cos(a), cy + r * Math.sin(a), big ? 9 : 6.5);
    ctx.globalAlpha = 1;
  }

  if (!names) return;
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = th.soft;
  for (let st = 0; st < S; st += nameEvery(S)) {
    if (S - st < nameEvery(S) && st) break; // too near the first
    const a = angle(0, st * e.p.world.spacing);
    const r = size / 2 - 10;
    const side = Math.cos(a);
    const width = ctx.measureText(names[st]).width;
    ctx.textAlign = Math.abs(side) < 0.2 ? 'center' : side > 0 ? 'left' : 'right';
    const x = cx + r * side;
    ctx.fillText(names[st], ctx.textAlign === 'left' ? Math.min(x, w - width - 2) : ctx.textAlign === 'right' ? Math.max(x, width + 2) : x, cy + r * Math.sin(a));
  }
}
