// Requests the data of the codes in sight. Pure (time and the loader are injected), so it can be tested.
//  - Each code is asked for once per session of the view: a definitive answer is never asked again.
//  - Codes that appear a few frames apart travel in one request (a short batch window).
//  - A code is marked as answered the moment its answer arrives, not after the next render, so a frame
//    that arrives in between does not ask for it again.
//  - Temporary answers (no network, server error) are shown and asked again with a growing wait, only
//    while the code is still in sight (each frame calls `want`).

/** Window that gathers the codes of several frames into one request. */
export const BATCH_MS = 120;
/** Waits before asking again after a temporary answer; the last one repeats. */
export const RETRY_MS = [1000, 2000, 4000, 8000, 15000];

export type Clock = { now: () => number; setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (handle: unknown) => void };

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type CardRequests<T> = {
  /** Codes in sight now; only the ones that need it are asked for. */
  want: (ids: string[]) => void;
  /** Stops pending work (the view closed): late answers are dropped. */
  stop: () => void;
};

export function createCardRequests<T>(
  load: (ids: string[]) => Promise<Map<string, T>>,
  deliver: (found: Map<string, T>) => void,
  isTransient: (value: T) => boolean,
  clock: Clock = realClock,
): CardRequests<T> {
  const settled = new Set<string>();
  const pending = new Set<string>();
  const queued = new Set<string>();
  const retry = new Map<string, { at: number; attempts: number }>();
  let timer: unknown = null;
  let alive = true;

  async function flush() {
    timer = null;
    const ids = [...queued];
    queued.clear();
    if (!alive || !ids.length) return;
    ids.forEach((id) => pending.add(id));
    const found = await load(ids).catch(() => null);
    ids.forEach((id) => pending.delete(id));
    if (!alive) return;
    const now = clock.now();
    for (const id of ids) {
      const value = found?.get(id);
      if (value !== undefined && !isTransient(value)) { settled.add(id); retry.delete(id); continue; }
      const attempts = (retry.get(id)?.attempts ?? 0) + 1;
      retry.set(id, { at: now + RETRY_MS[Math.min(attempts, RETRY_MS.length) - 1], attempts });
    }
    if (found?.size) deliver(found);
  }

  return {
    want(ids) {
      if (!alive) return;
      const now = clock.now();
      let added = false;
      for (const id of ids) {
        if (settled.has(id) || pending.has(id) || queued.has(id)) continue;
        const wait = retry.get(id);
        if (wait && wait.at > now) continue;
        queued.add(id);
        added = true;
      }
      if (added && timer === null) timer = clock.setTimeout(() => void flush(), BATCH_MS);
    },
    stop() {
      alive = false;
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
    },
  };
}
