import { describe, expect, it } from 'vitest';
import { type Job, Pool } from '../src/pool';

/** Stands in for a Worker; the test decides when it answers. */
class Fake {
  onmessage: ((m: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  stopped = false;
  sent: unknown;
  postMessage(x: unknown) { this.sent = x; }
  terminate() { this.stopped = true; }
}
const setup = (cap: number) => {
  const made: Fake[] = [];
  const heard: string[] = [];
  const job = (key: string, priority = 0): Job => ({
    key, priority, message: key,
    make: () => { const f = new Fake(); made.push(f); return f as unknown as Worker; },
    onMessage: (d) => { heard.push(`${key}:${d}`); return d === 'done'; },
    onError: () => { heard.push(`${key}:failed`); },
  });
  return { pool: new Pool(cap), made, heard, job, running: () => made.filter((f) => !f.stopped).map((f) => f.sent) };
};

describe('the worker pool', () => {
  it('runs the most urgent first, and no more than it may', () => {
    const { pool, made, heard, job, running } = setup(2);
    pool.want('a', [job('late', 5), job('soon', 1), job('now', 0)]);
    expect(running()).toEqual(['now', 'soon']);
    made[0].onmessage!({ data: 'part' });
    expect(running()).toEqual(['now', 'soon']);
    made[0].onmessage!({ data: 'done' });
    expect(running()).toEqual(['soon', 'late']);
    expect(heard).toEqual(['now:part', 'now:done']);
  });
  it('shares its places between groups', () => {
    const { pool, job, running } = setup(2);
    pool.want('a', [job('a1', 3), job('a2', 4)]);
    pool.want('b', [job('b1', 0)]);
    expect(running()).toEqual(['a1', 'a2']);
    pool.want('a', [job('a1', 3)]);
    expect(running()).toEqual(['a1', 'b1']);
  });
  it('stops what is no longer wanted, keeps what still is, and ignores late answers', () => {
    const { pool, made, heard, job, running } = setup(2);
    pool.want('a', [job('old'), job('both')]);
    pool.want('a', [job('both'), job('new')]);
    expect(running()).toEqual(['both', 'new']);
    made[0].onmessage?.({ data: 'done' });
    expect(heard).toEqual([]);
  });
  it('frees the place after a failure', () => {
    const { pool, made, heard, job, running } = setup(1);
    pool.want('a', [job('x'), job('y', 1)]);
    made[0].onerror!({ message: 'no' });
    expect(heard).toEqual(['x:failed']);
    expect(running()).toEqual(['y']);
  });
});
