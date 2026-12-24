import { useEffect, useMemo, useReducer, useRef } from 'react';
import { type Job, pool } from '../pool';
import type { SearchJob, SearchReply } from '../searchWorker';
import type { Params, Scale } from '../sim/params';
import saved from '../sim/saved.json';
import { choose, type Choice, firstPass, limitFor, type Option, type Rung, searchKey, type Setup, type Step, withSetup } from '../sim/search';
import { DESIGN_IDS, type DesignId } from '../sim/types';
import type { Settings } from '../state';

/** Where a design's trains come from right now. */
export interface View {
  limit: number;
  manual: boolean;
  /** Its trains are decided, so it can be simulated. */
  settled: boolean;
  /** Every budget has been worked out too. */
  complete: boolean;
  choice: Choice | null;
  step: Step | null;
}
export type Views = Record<Scale, Record<DesignId, View>>;
interface Answer { rungs: Rung[]; options: (Option | undefined)[] }

const SCALES = ['sketch', 'city'] as const;
/** Everything tried so far, so that going back to an earlier scenario is instant. Starts with the standard ones. */
const book = new Map<string, Answer>(Object.entries(saved as unknown as Record<string, Answer>));

function look(id: DesignId, p: Params, s: Settings, scale: Scale): View {
  const { limit: asked, extra, manual } = s.tuning[scale];
  const limit = asked ?? limitFor(p);
  const none = { limit, manual: false, settled: false, complete: false, choice: null, step: null };
  if (manual.includes(id)) return { ...none, manual: true, settled: true, complete: true };
  const a = book.get(searchKey(id, p));
  if (!a) return none;
  const percent = extra[id] ?? 0;
  const view = (options: Option[], complete: boolean): View => {
    const choice = choose(id, p, options, limit, percent);
    return { ...none, settled: true, complete, choice, step: choice?.steps[choice.at] ?? null };
  };
  if (a.rungs.every((_, i) => a.options[i])) return view(a.options as Option[], true);
  // The starting point is known before the rest, but where a bigger budget leads isn't.
  const first = percent ? null : firstPass(id, p, a.rungs, a.options, limit);
  return first && 'option' in first ? view([first.option], false) : none;
}

/** Chooses trains for every design that isn't on manual, working in the background, and gives the settings with those filled in. */
export function useTuning(s: Settings): { settings: Settings; views: Views; ready: Record<Scale, boolean> } {
  const [version, learned] = useReducer((n: number) => n + 1, 0);
  /** Until new trains are chosen, a design keeps the ones it had. */
  const held = useRef<Partial<Record<string, Setup>>>({});

  const out = useMemo(() => {
    const settings = { ...s };
    const views = {} as Views;
    for (const scale of SCALES) {
      views[scale] = {} as Views[Scale];
      for (const id of DESIGN_IDS) {
        const v = (views[scale][id] = look(id, s[scale], s, scale));
        const slot = `${scale}.${id}`;
        if (v.manual) delete held.current[slot];
        else if (v.settled) held.current[slot] = v.step?.option.setup ?? v.choice?.fallback;
        const setup = held.current[slot];
        if (setup) settings[scale] = withSetup(settings[scale], id, setup);
      }
    }
    const done = (scale: Scale) => DESIGN_IDS.every((id) => views[scale][id].settled);
    return { settings, views, ready: { sketch: done('sketch'), city: done('city') } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, version]);

  const asked = useRef<Settings | null>(null);
  useEffect(() => {
    const go = () => {
      asked.current = s;
      const jobs: Job[] = [];
      for (const scale of SCALES)
        for (const id of DESIGN_IDS) {
          const v = out.views[scale][id];
          if (v.complete) continue;
          const params = s[scale];
          const key = searchKey(id, params);
          const active = scale === s.scale;
          const add = (i: number | null, priority: number) => {
            const rung = i === null ? null : book.get(key)!.rungs[i];
            const store = (r: SearchReply) => {
              if ('rungs' in r) book.set(key, { rungs: r.rungs, options: [] });
              else book.get(key)!.options[i!] = r.option;
              learned();
            };
            jobs.push({
              key: `${key}#${i}`, priority,
              make: () => new Worker(new URL('../searchWorker.ts', import.meta.url), { type: 'module' }),
              message: { id, params, rung } satisfies SearchJob,
              onMessage: (r: SearchReply) => { store(r); return true; },
              // Something that can't be simulated can't be chosen, and mustn't hold up the rest.
              onError: (message) => { console.error(id, message); store(rung ? { option: { setup: rung.setup, copes: false, hour: null } } : { rungs: [] }); },
            });
          };
          const a = book.get(key);
          if (!a) { add(null, active ? 0 : 4); continue; }
          const percent = s.tuning[scale].extra[id];
          const first = percent ? null : firstPass(id, params, a.rungs, a.options, v.limit);
          const next = first && 'next' in first ? first.next : -1;
          // The size not being shown needs only its starting points.
          a.rungs.forEach((_, i) => {
            if (a.options[i]) return;
            if (i === next) add(i, active ? 0 : 4);
            else if (active) add(i, v.settled ? 2 : 1);
            else if (!v.settled) add(i, 5);
          });
        }
      pool.want('search', jobs);
    };
    // Wait for a slider to stop moving, but carry on at once with work already begun.
    if (asked.current === s || !asked.current) { go(); return; }
    const timer = setTimeout(go, 250);
    return () => clearTimeout(timer);
  }, [s, out]);
  useEffect(() => () => pool.want('search', []), []);
  return out;
}
