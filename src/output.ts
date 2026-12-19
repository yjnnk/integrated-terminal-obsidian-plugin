const BATCH = 16 * 1024;
const HIGH_WATER = 64 * BATCH;

export function connectOutput(
  source: {
    onData(handler: (data: string) => void): { dispose(): void };
    pause(): void;
    resume(): void;
  },
  terminal: { write(data: string, done: () => void): void }
) {
  let pending = "";
  let inFlight = 0;
  let paused = false;
  let disposed = false;

  function flush() {
    const batch = pending;
    pending = "";
    const size = batch.length;
    inFlight += size;
    if (!paused && inFlight >= HIGH_WATER) {
      paused = true;
      source.pause();
    }
    terminal.write(batch, () => {
      if (disposed) return;
      inFlight -= size;
      if (!inFlight && pending) flush();
      if (paused && inFlight <= HIGH_WATER / 2) {
        paused = false;
        source.resume();
      }
    });
  }

  const subscription = source.onData(data => {
    if (!data || disposed) return;
    pending += data;
    // Echo immediately when idle. Coalesce only while xterm is busy.
    if (!inFlight || data.length >= 1024 || pending.length >= BATCH) flush();
  });

  return {
    dispose() {
      disposed = true;
      pending = "";
      subscription.dispose();
      if (paused) source.resume();
    }
  };
}
