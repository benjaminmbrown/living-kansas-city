/** A long walk over many things, taken a few milliseconds at a time so that frames keep coming in between. */
export class Walk<T> {
  private it: Iterator<T>;
  constructor(things: Iterable<T>, private each: (t: T) => void, private clock: () => number = () => performance.now()) { this.it = things[Symbol.iterator](); }
  /** Carries on for about this long. True once everything has been visited. */
  step(ms: number) {
    const end = this.clock() + ms;
    do { for (let i = 0; i < 32; i++) { const n = this.it.next(); if (n.done) return true; this.each(n.value); } } while (this.clock() < end);
    return false;
  }
}
