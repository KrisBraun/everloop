import { useEffect, useRef, useState } from 'react';
import { pool } from '../pool';
import type { CapacityResult } from '../sim/capacity';
import type { Params, Scale } from '../sim/params';
import type { Burst, HourResult } from '../sim/standardHour';
import { DESIGN_IDS, type DesignId } from '../sim/types';
import type { Settings } from '../state';
import type { Job, Reply } from '../worker';
import type { Views } from './tuning';

export interface Result { hour: HourResult; capacity: CapacityResult | null; sweeping: boolean }
export type Results = Record<Scale, Partial<Record<DesignId, Result>>>;

/** Everything a design's results depend on. Prices are applied afterwards, so they aren't here. */
const keyOf = (id: DesignId, p: Params, burst: Burst | null) => JSON.stringify([p.world, p.crowd, p.seed, p[id], burst]);

/** Keeps the comparison up to date in the background, rerunning only designs whose settings changed. */
export function useResults(s: Settings, views: Views): { results: Results; stale: Set<string> } {
  const [results, setResults] = useState<Results>({ sketch: {}, city: {} });
  const [stale, setStale] = useState<Set<string>>(new Set());
  const shown = useRef(new Map<string, string>());

  useEffect(() => {
    const timer = setTimeout(() => {
      for (const scale of ['sketch', 'city'] as const)
        for (const id of DESIGN_IDS) {
          const p = s[scale];
          const slot = `${scale}.${id}`;
          const mark = (busy: boolean) => setStale((x) => {
            if (x.has(slot) === busy) return x;
            const n = new Set(x);
            if (busy) n.add(slot);
            else n.delete(slot);
            return n;
          });
          // Wait for the design's trains to be chosen.
          if (!views[scale][id].settled) {
            shown.current.delete(slot);
            pool.want(slot, []);
            mark(true);
            continue;
          }
          // The stadium crowd belongs to the size being watched; the other size only supplies costs.
          const active = scale === s.scale;
          const { burst: crowd } = s.people[scale];
          const burst = active && s.burstOn && crowd.people > 0 ? crowd : null;
          const key = keyOf(id, p, burst) + active;
          if (shown.current.get(slot) === key) continue;
          shown.current.set(slot, key);
          const update = (f: (r?: Result) => Result) => setResults((r) => ({ ...r, [scale]: { ...r[scale], [id]: f(r[scale][id]) } }));
          // Choosing the trains has often simulated this very hour already.
          const known = burst ? null : (views[scale][id].step?.option.hour ?? null);
          if (known) {
            update(() => ({ hour: known, capacity: null, sweeping: active }));
            mark(false);
            if (!active) { pool.want(slot, []); continue; }
          } else mark(true);
          pool.want(slot, [{
            key, priority: !active ? 4 : known ? 3 : 1,
            make: () => new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' }),
            message: { id, params: p, burst, sweep: active, hour: known } satisfies Job,
            onMessage: (m: Reply) => {
              if (m.kind === 'hour') {
                update(() => ({ hour: m.hour, capacity: null, sweeping: active }));
                mark(false);
                return !active;
              }
              update((r) => ({ hour: r!.hour, capacity: m.result, sweeping: !m.done }));
              return m.done;
            },
            onError: (message) => {
              console.error(slot, message);
              // Old results would look current, so drop them.
              setResults((r) => ({ ...r, [scale]: { ...r[scale], [id]: undefined } }));
              mark(false);
            },
          }]);
        }
    }, 250);
    return () => clearTimeout(timer);
  }, [s, views]);

  useEffect(() => {
    const seen = shown.current;
    return () => {
      seen.forEach((_, slot) => pool.want(slot, []));
      seen.clear();
    };
  }, []);
  return { results, stale };
}
