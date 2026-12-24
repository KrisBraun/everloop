/**
 * The side track at a station, in metres along the line from the station. It leaves the main track at
 * `start` (negative), is fully beside it `ramp` metres later, and has rejoined it by `end`.
 * Both the rails and the vehicles on them are drawn from this, so they can't disagree. `brake` is the distance needed to stop from full speed.
 */
export interface Siding { start: number; end: number; ramp: number; brake: number }

/** Longest switch, metres. */
export const RAMP = 60;

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** How far over the side track is, `x` metres past its station: 0 on the main track, 1 fully beside it. */
export const sidingAt = (g: Siding, x: number) => (x < 0 ? ease((x - g.start) / g.ramp) : ease((g.end - x) / g.ramp));

/** The same for a point at `s` on a vehicle that uses only the side tracks at the stations it serves. */
export const sideAt = (g: Siding, via: { from: number; to: number }, s: number) => Math.max(sidingAt(g, s - via.from), sidingAt(g, s - via.to));

/**
 * Where something is that stands at `from`, meets a point moving at a steady speed, travels with it, and
 * stops at `to`. `at` is the moving point; `brake` is the distance needed to stop from that speed.
 */
export function glide(from: number, to: number, at: number, brake: number): number {
  const soft = (y: number) => (y <= -brake ? 0 : y >= brake ? y : (y + brake) ** 2 / (4 * brake));
  return at - from < to - at ? from + soft(at - from) : to - soft(to - at);
}
