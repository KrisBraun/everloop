import { describe, expect, it } from 'vitest';
import { defaultParams } from '../src/sim/params';
import { attempt, plan, searchKey } from '../src/sim/search';
import saved from '../src/sim/saved.json';
import { DESIGN_IDS } from '../src/sim/types';

const book = saved as any;
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

// If these fail after a change to the simulation, run `npm run save`.
describe('saved answers', () => {
  it.each(DESIGN_IDS)('%s: match a fresh search on the small line', (id) => {
    for (const shape of ['even', 'rush'] as const) {
      const p = defaultParams('sketch');
      p.crowd.shape = shape;
      const rungs = plan(id, p);
      expect(book[searchKey(id, p)]).toEqual(plain({ rungs, options: rungs.map((r) => attempt(id, p, r)) }));
    }
  });
  it('covers both sizes, spread out and downtown', () => {
    for (const scale of ['sketch', 'city'] as const) for (const shape of ['even', 'rush'] as const) for (const id of DESIGN_IDS) {
      const p = defaultParams(scale);
      p.crowd.shape = shape;
      expect(book).toHaveProperty([searchKey(id, p)]);
    }
  });
});
