import type { Params } from './params';
import { rng } from './rng';

export interface Spawn { t: number; party: number; size: number; origin: number; dest: number }

/** The stream of people turning up. Depends only on crowd settings and seed, never on the design. */
export class Demand {
  private next: number;
  private party = 0;
  private rand: () => number;
  /** Cumulative chance of each origin-destination pair. A commute pattern would change only this. */
  private table: { origin: number; dest: number; upTo: number }[] = [];
  private sizes: number[];
  private rate: number;

  constructor(p: Params) {
    this.rand = rng(p.seed);
    const { group2, group3, group4 } = p.crowd;
    const extra = group2 + group3 + group4;
    const k = extra > 100 ? 100 / extra : 1;
    this.sizes = [group2, group3, group4].map((g) => (g * k) / 100);
    const mean = 1 + this.sizes[0] + 2 * this.sizes[1] + 3 * this.sizes[2];
    this.rate = p.crowd.perHour / 3600 / mean;

    const S = p.world.stations;
    const down = new Set([p.crowd.downtownA % S, p.crowd.downtownB % S]);
    const share = p.crowd.shape === 'rush' ? p.crowd.rushShare / 100 : 0;
    let sum = 0;
    for (let o = 0; o < S; o++) {
      const targets = [...down].filter((d) => d !== o).length;
      for (let d = 0; d < S; d++) {
        if (d === o) continue;
        sum += (1 - share) / (S - 1) + (down.has(d) ? share / targets : 0);
        this.table.push({ origin: o, dest: d, upTo: sum });
      }
    }
    for (const row of this.table) row.upTo /= sum;
    this.next = this.gap();
  }

  private gap() {
    return this.rate > 0 ? -Math.log(1 - this.rand()) / this.rate : Infinity;
  }

  /** Groups arriving up to and including time t. */
  until(t: number): Spawn[] {
    const out: Spawn[] = [];
    while (this.next <= t) {
      const x = this.rand();
      const row = this.table.find((r) => x < r.upTo) ?? this.table[this.table.length - 1];
      const y = this.rand();
      const [a, b, c] = this.sizes;
      const size = y < c ? 4 : y < c + b ? 3 : y < c + b + a ? 2 : 1;
      out.push({ t: this.next, party: this.party++, size, origin: row.origin, dest: row.dest });
      this.next += this.gap();
    }
    return out;
  }
}
