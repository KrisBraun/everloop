import { Engine } from './sim/engine';
import type { Params } from './sim/params';
import { warmup, type Burst } from './sim/standardHour';
import { quantile } from './sim/stats';
import { DESIGN_IDS, type DesignId, type Rider, type Traveller } from './sim/types';

const RECENT = 1500;

export interface PanelStats { waiting: number; median: number; p90: number; trips: number }

/** The six running simulations, kept on one clock. */
export class Live {
  t = 0;
  /** Designs that can't run at all with the current settings. */
  failed = new Set<DesignId>();
  engines = new Map<DesignId, Engine>();
  ready = false;
  /** Bumped on restart, so views can forget old positions. */
  run = 0;
  /** How far the warm-up has got, from 0 to 1. */
  get progress() {
    const done = [...this.engines.values()].reduce((n, e) => n + Math.max(0, Math.min(1, e.t / this.start)), this.failed.size);
    return done / DESIGN_IDS.length;
  }
  private todo: DesignId[] = [];
  private params: Params | null = null;
  /** Trips ending before this are left out: early on, only short ones have had time to finish. */
  private settled = 0;
  /** The animation starts here, once platforms and vehicles look like an ordinary day. */
  private start = 0;

  restart(p: Params) {
    this.params = p;
    this.engines.clear();
    this.todo = [...DESIGN_IDS];
    this.failed.clear();
    this.settled = warmup(p) * 0.75;
    this.start = warmup(p) + 300;
    this.t = this.start;
    this.ready = false;
    this.run++;
  }

  /** Moves everything on by `seconds`, but never spends more than about `budget` ms doing it. */
  advance(seconds: number, budget = 12) {
    if (!this.params) return;
    // Nothing is moving yet during the warm-up, so it can have more of each frame.
    const stop = performance.now() + (this.ready ? budget : Math.max(budget, 40));
    if (!this.ready) {
      while (this.todo.length && performance.now() < stop) {
        const id = this.todo[0];
        try {
          const e = this.engines.get(id) ?? new Engine(id, this.params);
          this.engines.set(id, e);
          while (e.t < this.start && performance.now() < stop) e.advanceTo(Math.min(this.start, e.t + 20));
          if (e.t >= this.start) this.todo.shift();
        } catch (err) {
          // One design failing mustn't stop the others.
          console.error(id, err);
          this.engines.delete(id);
          this.failed.add(id);
          this.todo.shift();
        }
      }
      this.ready = !this.todo.length;
      return;
    }
    // In small shared steps, so that if we run out of time they are all still together.
    let left = seconds;
    while (left > 0 && performance.now() < stop) {
      const dt = Math.min(left, 0.5);
      this.t += dt;
      left -= dt;
      for (const e of this.engines.values()) e.advanceTo(this.t);
    }
    for (const e of this.engines.values()) if (e.finished.length > RECENT * 3) e.finished.splice(0, e.finished.length - RECENT);
  }

  burst(b: Burst) {
    if (this.ready) for (const e of this.engines.values()) e.addBurst(b.station, b.people);
  }

  /** Starts someone on the same trip, at the same moment, in every design. */
  send(who: Traveller) {
    if (!this.ready || who.origin === who.dest) return;
    for (const e of this.engines.values()) {
      // Earlier outings that are over needn't be drawn or tracked any more.
      e.travellers = e.travellers.filter((r) => r.state !== 'done' || r.vip!.key !== who.key);
      e.addTraveller({ ...who });
    }
  }

  latest(id: DesignId, key: string): Rider | undefined {
    return [...(this.engines.get(id)?.travellers ?? [])].reverse().find((r) => r.vip!.key === key);
  }

  stats(id: DesignId): PanelStats | null {
    const e = this.engines.get(id);
    if (!e || !this.ready) return null;
    const trips = e.finished.slice(-RECENT).filter((r) => !r.vip && r.tEnd >= this.settled).map((r) => r.tEnd - r.t0).sort((a, b) => a - b);
    return { waiting: e.waiting, median: quantile(trips, 0.5), p90: quantile(trips, 0.9), trips: trips.length };
  }
}
