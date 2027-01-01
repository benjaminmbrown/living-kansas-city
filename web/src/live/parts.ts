/** A large shape is made in parts, each up to its next `yield`. Does as many of them as fit in a frame, more where frames come slowly, or it would take for ever there. True when all is done. */
export function parts(work: Generator<void, void, void>, frameMs: number): boolean {
  const until = performance.now() + Math.max(2, Math.min(250, frameMs) * 0.12); do if (work.next().done) return true; while (performance.now() < until); return false;
}
