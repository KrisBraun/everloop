/** Seconds to travel `d` metres from standstill to standstill. */
export function runTime(d: number, v: number, a: number): number {
  return d >= (v * v) / a ? d / v + v / a : 2 * Math.sqrt(d / a);
}

/** Metres covered `t` seconds into that trip. */
export function runPos(d: number, v: number, a: number, t: number): number {
  const total = runTime(d, v, a);
  if (t <= 0) return 0;
  if (t >= total) return d;
  const peak = Math.min(v, Math.sqrt(d * a));
  const ramp = peak / a;
  if (t < ramp) return 0.5 * a * t * t;
  if (t > total - ramp) return d - 0.5 * a * (total - t) ** 2;
  return 0.5 * a * ramp * ramp + peak * (t - ramp);
}

export const mod = (x: number, n: number) => ((x % n) + n) % n;
