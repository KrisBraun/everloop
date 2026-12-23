import { rng } from '../sim/rng';
import type { DesignId, Rider, Traveller, VehicleView } from '../sim/types';

export interface Theme { ink: string; soft: string; line: string; surface: string; plane: string; alert: string; design: Record<DesignId, string> }

export function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return {
    ink: v('--ink'), soft: v('--soft'), line: v('--line'), surface: v('--surface'), plane: v('--plane'), alert: v('--alert'),
    design: { subway: v('--subway'), skip: v('--skip'), collector: v('--collector'), slip: v('--slip'), sleeve: v('--sleeve'), pods: v('--pods') },
  };
}

/** People who have waited this long are drawn in the alert colour. */
export const LONG_WAIT = 300;
export const waitedLong = (r: Rider, t: number) => t - r.t0 > LONG_WAIT;

export function shapePath(ctx: CanvasRenderingContext2D, shape: Traveller['shape'], x: number, y: number, r: number) {
  ctx.beginPath();
  if (shape === 'square') {
    ctx.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
    return;
  }
  const points = shape === 'star' ? 10 : shape === 'triangle' ? 3 : 4;
  for (let i = 0; i < points; i++) {
    const rad = shape === 'star' && i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / points;
    ctx.lineTo(x + rad * Math.cos(a), y + rad * Math.sin(a));
  }
  ctx.closePath();
}

export function drawTraveller(ctx: CanvasRenderingContext2D, th: Theme, v: Traveller, x: number, y: number, r: number) {
  shapePath(ctx, v.shape, x, y, r);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = th.surface;
  ctx.stroke();
  ctx.fillStyle = th.ink;
  ctx.fill();
}

/** Sizes a canvas for the screen's pixel density and returns a cleared context in CSS pixels. */
export function prepare(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  const k = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

/** A small fixed offset per person (-0.5 to 0.5), so crowds don't look like graph paper. */
export const jitter = (id: number, salt: number) => (((id * 7919 + salt * 104729) % 97) + 97) % 97 / 96 - 0.5;

const layouts = new Map<number, number[]>();
/** Scatters seat numbers over a car, so a half-full one looks half full rather than front-loaded. */
export function spot(i: number, cap: number) {
  let order = layouts.get(cap);
  if (!order) {
    const rand = rng(cap);
    order = Array.from({ length: cap }, (_, k) => k);
    for (let k = cap - 1; k > 0; k--) {
      const m = Math.floor(rand() * (k + 1));
      [order[k], order[m]] = [order[m], order[k]];
    }
    layouts.set(cap, order);
  }
  return order[i];
}

export const isRailCar = (v: VehicleView) => v.kind === 'train' || v.kind === 'slip' || v.kind === 'collector' || v.kind === 'sleeve' || v.kind === 'shell';
/** How long a finished traveller stays visible at their destination, in simulated seconds. */
export const LINGER = 60;
