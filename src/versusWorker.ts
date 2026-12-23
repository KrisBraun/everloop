import type { Params } from './sim/params';
import { option, type Option, type Rival } from './sim/versus';

export interface VersusJob { id: Rival; params: Params; trains: number }

self.onmessage = (msg: MessageEvent<VersusJob>) => {
  const { id, params, trains } = msg.data;
  self.postMessage(option(id, params, trains) satisfies Option | null);
};
