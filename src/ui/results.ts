import { useEffect, useRef, useState } from 'react';
import type { CapacityResult } from '../sim/capacity';
import type { Params, Scale } from '../sim/params';
import type { Burst, HourResult } from '../sim/standardHour';
import { DESIGN_IDS, type DesignId } from '../sim/types';
import type { Settings } from '../state';
import type { Job, Reply } from '../worker';

export interface Result { hour: HourResult; capacity: CapacityResult | null; sweeping: boolean }
export type Results = Record<Scale, Partial<Record<DesignId, Result>>>;

/** Everything a design's results depend on. Prices are applied afterwards, so they aren't here. */
const keyOf = (id: DesignId, p: Params, burst: Burst | null) => JSON.stringify([p.world, p.crowd, p.seed, p[id], burst]);

/** Keeps the comparison up to date in the background, rerunning only designs whose settings changed. */
export function useResults(s: Settings): { results: Results; stale: Set<string> } {
  const [results, setResults] = useState<Results>({ sketch: {}, city: {} });
  const [stale, setStale] = useState<Set<string>>(new Set());
  const jobs = useRef(new Map<string, { key: string; worker: Worker }>());

  useEffect(() => {
    const timer = setTimeout(() => {
      for (const scale of ['sketch', 'city'] as const)
        for (const id of DESIGN_IDS) {
          const p = s[scale];
          const slot = `${scale}.${id}`;
          // The stadium crowd belongs to the size being watched; the other size only supplies costs.
          const active = scale === s.scale;
          const { burst: crowd } = s.people[scale];
          const burst = active && s.burstOn && crowd.people > 0 ? crowd : null;
          const key = keyOf(id, p, burst) + active;
          const old = jobs.current.get(slot);
          if (old?.key === key) continue;
          old?.worker.terminate();
          const worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
          jobs.current.set(slot, { key, worker });
          setStale((x) => new Set(x).add(slot));
          const update = (f: (r?: Result) => Result) => setResults((r) => ({ ...r, [scale]: { ...r[scale], [id]: f(r[scale][id]) } }));
          const finish = () => {
            setStale((x) => {
              const n = new Set(x);
              n.delete(slot);
              return n;
            });
          };
          worker.onmessage = (msg: MessageEvent<Reply>) => {
            const m = msg.data;
            if (m.kind === 'hour') {
              update(() => ({ hour: m.hour, capacity: null, sweeping: active }));
              finish();
              if (!active) worker.terminate();
            } else {
              update((r) => ({ hour: r!.hour, capacity: m.result, sweeping: !m.done }));
              if (m.done) worker.terminate();
            }
          };
          worker.onerror = (err) => {
            console.error(slot, err.message);
            // Old results would look current, so drop them.
            setResults((r) => ({ ...r, [scale]: { ...r[scale], [id]: undefined } }));
            finish();
          };
          worker.postMessage({ id, params: p, burst, sweep: active } satisfies Job);
        }
    }, 250);
    return () => clearTimeout(timer);
  }, [s]);

  useEffect(() => {
    const running = jobs.current;
    return () => {
      running.forEach((j) => j.worker.terminate());
      running.clear();
    };
  }, []);
  return { results, stale };
}
