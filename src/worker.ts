import { capacity } from './sim/capacity';
import { standardHour, type Burst, type HourResult } from './sim/standardHour';
import type { CapacityResult } from './sim/capacity';
import type { Params } from './sim/params';
import type { DesignId } from './sim/types';

export interface Job { id: DesignId; params: Params; burst: Burst | null; sweep: boolean; /** The standard hour, if it is already known. */ hour: HourResult | null }
export type Reply = { kind: 'hour'; hour: HourResult } | { kind: 'capacity'; result: CapacityResult; done: boolean };

self.onmessage = (msg: MessageEvent<Job>) => {
  const { id, params, burst, sweep, hour } = msg.data;
  const send = (r: Reply) => self.postMessage(r);
  if (!hour) send({ kind: 'hour', hour: standardHour(id, params, burst) });
  if (sweep) send({ kind: 'capacity', done: true, result: capacity(id, params, (result) => send({ kind: 'capacity', done: false, result })) });
};
