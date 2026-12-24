// Works out the setups for both lines, with trips spread out and mostly downtown, so the page has them at once. Run with: npm run save
// Run it again after changing anything in src/sim that affects results; a test compares the two.
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { defaultParams, type Scale } from '../src/sim/params';
import { attempt, plan, searchKey } from '../src/sim/search';
import { DESIGN_IDS, type DesignId } from '../src/sim/types';

const here = fileURLToPath(import.meta.url);
const [scale, shape, id] = process.argv.slice(2) as [Scale?, ('even' | 'rush')?, DesignId?];
if (scale && shape && id) {
  const p = defaultParams(scale);
  p.crowd.shape = shape;
  const rungs = plan(id, p);
  process.stdout.write(JSON.stringify([searchKey(id, p), { rungs, options: rungs.map((r) => attempt(id, p, r)) }]));
} else {
  const jobs = (['city', 'sketch'] as const).flatMap((sc) => (['rush', 'even'] as const).flatMap((sh) => [...DESIGN_IDS].reverse().map((d) => [sc, sh, d])));
  const out: Record<string, unknown> = {};
  const one = (job: string[]) => new Promise<void>((done, fail) =>
    execFile(process.execPath, ['--import', 'tsx', here, ...job], { maxBuffer: 1e8 }, (err, text) => {
      if (err) return fail(err);
      const [key, answer] = JSON.parse(text);
      out[key] = answer;
      done();
    }));
  const next = async (): Promise<void> => { const job = jobs.shift(); if (job) { await one(job); await next(); } };
  await Promise.all(Array.from({ length: Math.max(2, Math.min(8, availableParallelism() - 2)) }, next));
  // In a fixed order, so that saving twice changes nothing.
  writeFileSync(new URL('../src/sim/saved.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)))) + '\n');
}
