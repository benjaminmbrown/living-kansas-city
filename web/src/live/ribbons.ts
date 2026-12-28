/** One line on the ground, laid over the land: its points, its colour, and whether it comes back to where it began. */
export interface Laid<C> { q: [number, number, number][]; c: C; closed: boolean }
type Path = [number, number][];

/**
 * Trails and the edges of fields, kept from one redraw to the next. The map's marks are made anew every half minute and with
 * much of the live news; thousands of lines were laid over the land again each time, though none had moved, and the page stood
 * still for it. A line is laid once for as long as its path is the same one and the land is, and `changed` says whether the
 * ribbons have to be drawn again at all.
 */
export class Ribbons<C extends { getHex(): number }> {
  private kept = new WeakMap<Path, Laid<C>>(); private land: unknown; private was: unknown[] = []; private now: unknown[] = [];
  constructor(private lay: (path: Path) => [number, number, number][]) {}
  /** Before the first line of a redraw. `land` is the ground they lie on: another one, and every line is laid again. */
  begin(land: unknown) { if (land !== this.land) { this.land = land; this.kept = new WeakMap(); this.was = []; } this.now = []; }
  add(path: Path, c: C, quiet = false): Laid<C> {
    let l = this.kept.get(path);
    if (!l) { const a = path[0], b = path[path.length - 1]; this.kept.set(path, (l = { q: this.lay(path), c, closed: path.length > 3 && a[0] === b[0] && a[1] === b[1] })); }
    else if (l.c.getHex() !== c.getHex()) this.kept.set(path, (l = { ...l, c }));
    if (!quiet) this.now.push(l); return l;
  }
  /** After the last: the lines to draw, or null when they are the very ones drawn before. */
  changed(): Laid<C>[] | null { const a = this.was, b = this.now; this.was = b; return a.length === b.length && b.length > 0 && b.every((l, i) => l === a[i]) ? null : (b as Laid<C>[]); }
}
