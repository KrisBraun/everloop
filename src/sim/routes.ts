import { mod } from './motion';
import type { Link } from './types';

/**
 * Quickest way between stations, given the direct links a design offers. Every station is alike,
 * so a trip depends only on how far round it is. A new kind of link (a moving sidewalk, say)
 * is just another entry in the list.
 */
export class Routes {
  private best: Link[][] = [];
  private costs: number[];

  constructor(private S: number, links: Link[]) {
    const step = (l: Link) => (l.lane === 0 ? l.hops : -l.hops);
    const cost = (this.costs = new Array(S).fill(Infinity));
    cost[0] = 0;
    for (let round = 0; round < S; round++)
      for (let d = 1; d < S; d++)
        for (const l of links) cost[d] = Math.min(cost[d], l.time + cost[mod(d - step(l), S)]);
    for (let d = 0; d < S; d++)
      this.best.push(links.filter((l) => d > 0 && l.time + cost[mod(d - step(l), S)] <= cost[d] + 1e-6));
  }

  /** Every station can be reached from every other. */
  get complete() {
    return this.costs.every(Number.isFinite);
  }

  /** First leg. `tie` splits people evenly when both ways round are as quick. */
  next(from: number, to: number, tie: number): Link {
    const options = this.best[mod(to - from, this.S)];
    return options[tie % options.length];
  }

  cost(from: number, to: number) {
    return this.costs[mod(to - from, this.S)];
  }
}
