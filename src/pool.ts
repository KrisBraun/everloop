export interface Job {
  key: string;
  /** Lowest first. */
  priority: number;
  make: () => Worker;
  message: unknown;
  /** Returns true once there is nothing more to come. */
  onMessage: (data: any) => boolean;
  onError: (message: string) => void;
}

/** Shares a few background workers between everything that needs them, most urgent first. */
export class Pool {
  private wanted = new Map<string, Job[]>();
  private running = new Map<string, Worker>();
  constructor(private cap: number) {}

  /** Replaces what a group wants done. Work under way that it still wants carries on; the rest is stopped. */
  want(group: string, jobs: Job[]) {
    const keep = new Set(jobs.map((j) => j.key));
    for (const j of this.wanted.get(group) ?? []) if (!keep.has(j.key)) this.stop(group, j.key);
    this.wanted.set(group, jobs);
    this.fill();
  }

  private stop(group: string, key: string) {
    const id = `${group}/${key}`;
    const w = this.running.get(id);
    if (!w) return;
    w.onmessage = w.onerror = null;
    w.terminate();
    this.running.delete(id);
  }

  private fill() {
    const waiting = [...this.wanted].flatMap(([group, jobs]) => jobs.filter((j) => !this.running.has(`${group}/${j.key}`)).map((job) => ({ group, job })));
    waiting.sort((a, b) => a.job.priority - b.job.priority);
    for (const { group, job } of waiting.slice(0, Math.max(0, this.cap - this.running.size))) {
      const w = job.make();
      this.running.set(`${group}/${job.key}`, w);
      const finish = () => {
        this.stop(group, job.key);
        this.wanted.set(group, (this.wanted.get(group) ?? []).filter((j) => j.key !== job.key));
      };
      // The newest version of the job hears the answer, in case it was asked for again meanwhile.
      const now = () => this.wanted.get(group)?.find((j) => j.key === job.key) ?? job;
      w.onmessage = (m) => {
        const j = now();
        if (!j.onMessage(m.data)) return;
        finish();
        this.fill();
      };
      w.onerror = (e) => {
        const j = now();
        finish();
        j.onError(e.message);
        this.fill();
      };
      w.postMessage(job.message);
    }
  }
}

/** Leaves room for the page itself to stay smooth. */
export const pool = new Pool(Math.max(2, Math.min(8, (globalThis.navigator?.hardwareConcurrency ?? 4) - 2)));
