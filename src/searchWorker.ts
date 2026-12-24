import type { Params } from './sim/params';
import { attempt, type Option, plan, type Rung } from './sim/search';
import type { DesignId } from './sim/types';

/** With no rung, lists the setups worth trying. */
export interface SearchJob { id: DesignId; params: Params; rung: Rung | null }
export type SearchReply = { rungs: Rung[] } | { option: Option };

self.onmessage = (msg: MessageEvent<SearchJob>) => {
  const { id, params, rung } = msg.data;
  self.postMessage((rung ? { option: attempt(id, params, rung) } : { rungs: plan(id, params) }) satisfies SearchReply);
};
