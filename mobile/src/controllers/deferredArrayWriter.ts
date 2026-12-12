type Timer = ReturnType<typeof setTimeout>;
interface Pending { value: unknown[]; timer?: Timer }
interface WriterOptions {
  write: (key: string, value: unknown[]) => Promise<void>;
  afterInteractions: (callback: () => void) => void;
}

/** One ordered write chain per storage key; keep pending values until actually dispatched. */
export function createDeferredArrayWriter(options: WriterOptions) {
  const pending = new Map<string, Pending>();
  const writes = new Map<string, Promise<void>>();

  function dispatch(key: string, entry: Pending): void {
    if (pending.get(key) !== entry) return;
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    pending.delete(key);
    const previous = writes.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(() => options.write(key, entry.value));
    writes.set(key, next);
    const cleanup = () => { if (writes.get(key) === next) writes.delete(key); };
    void next.then(cleanup, cleanup);
  }

  function schedule(key: string, value: unknown[], delayMs: number): void {
    const previous = pending.get(key);
    if (previous?.timer !== undefined) clearTimeout(previous.timer);
    const entry: Pending = { value };
    pending.set(key, entry);
    entry.timer = setTimeout(() => {
      if (pending.get(key) !== entry) return;
      entry.timer = undefined;
      // Do not remove the pending entry yet: foreground loss can happen here.
      options.afterInteractions(() => dispatch(key, entry));
    }, delayMs);
  }

  function flush(key: string): void {
    const entry = pending.get(key);
    if (entry) dispatch(key, entry);
  }

  function flushAll(): void {
    for (const key of pending.keys()) flush(key);
  }

  async function drain(): Promise<void> {
    flushAll();
    await Promise.all([...writes.values()]);
  }

  return { schedule, flush, flushAll, drain };
}
