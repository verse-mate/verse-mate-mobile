const POLL_MS = 50;

let pending = 0;
let lastEnd = 0;

export const track = <T>(work: Promise<T>) => {
  pending++;
  return work.finally(() => {
    pending--;
    lastEnd = Date.now();
  });
};

export const untilQuiet = async (quietMs: number, limitMs: number) => {
  const start = Date.now();
  while (Date.now() - start < limitMs) {
    if (pending === 0 && Date.now() - Math.max(start, lastEnd) >= quietMs) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
