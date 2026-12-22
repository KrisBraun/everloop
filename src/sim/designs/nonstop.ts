import type { Engine } from '../engine';
import type { Notice } from '../types';

/**
 * Settings shared by the designs whose core never stops. Launching and braking need v²/a metres in
 * all; much beyond the station spacing the ramps of several stations pile on top of each other, so
 * speed is limited there.
 */
export function coreSpeed(e: Engine, asked: number, notices: Notice[]): number {
  const { accel, spacing } = e.p.world;
  const most = Math.sqrt(1.5 * spacing * accel);
  if (asked <= most) return asked;
  const v = Math.floor(most * 10) / 10;
  notices.push({ kind: 'limit', field: 'speed', text: `Stations are too close for ${asked} m/s at this acceleration. Running at ${v} m/s.` });
  return v;
}

/** Limits how many core trains share the loop so launches and followers have room. */
export function coreTrains(lap: number, asked: number, gap: number, notices: Notice[]): number {
  const most = Math.max(1, Math.floor(lap / gap));
  if (asked <= most) return asked;
  notices.push({ kind: 'limit', field: 'trains', text: `Only ${most} train${most > 1 ? 's' : ''} fit each way with these settings.` });
  return most;
}
