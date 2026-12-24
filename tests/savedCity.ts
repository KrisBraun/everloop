import { expect, it } from 'vitest';
import { defaultParams } from '../src/sim/params';
import { attempt, byRoughCost, firstPass, limitFor, plan, type Rung, searchKey } from '../src/sim/search';
import saved from '../src/sim/saved.json';
import type { DesignId } from '../src/sim/types';

const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

/** City size is slow to simulate, so its designs are checked in several files, which run side by side. */
export const checkCity = (ids: DesignId[]) =>
  it.each(ids)('%s: the saved starting point matches a fresh search at city size', (id) => {
    const p = defaultParams('city');
    const { rungs, options } = (saved as any)[searchKey(id, p)];
    expect(plain(plan(id, p))).toEqual(rungs);
    const first = firstPass(id, p, rungs as Rung[], options, limitFor(p)) as any;
    const i = byRoughCost(id, p, rungs).find((n) => options[n] === first.option)!;
    expect(plain(attempt(id, p, rungs[i]))).toEqual(first.option);
  });
