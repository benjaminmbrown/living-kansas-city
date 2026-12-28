import type { City } from '../../../shared/city.ts';

/**
 * The order of the full screen tour (city.json "showcase"): every stop comes once before any comes again, and the next one is among the nearest three left, so that the flights are short and
 * the way still differs each time. After dark it leaves out stops with nothing lit to see.
 */
export type Stop = NonNullable<City['showcase']>[number];
/** degrees a second, and the seconds that a whole turn takes */ export const TURN = 8, ROUND = 360 / TURN;
export class Showcase {
  private left: Stop[] = []; private last: Stop | null = null;
  constructor(private stops: Stop[], private rand: () => number = Math.random) {}
  next(lat: number, lon: number, dark: boolean): Stop {
    const fit = (l: Stop[]) => l.filter((s) => s !== this.last && !(dark && s.day)); let l = fit(this.left);
    if (!l.length) { this.left = [...this.stops]; l = fit(this.left); if (!l.length) l = this.stops; }
    const k = Math.cos((lat * Math.PI) / 180), far = (s: Stop) => Math.hypot(s.lat - lat, (s.lon - lon) * k), near = [...l].sort((a, b) => far(a) - far(b)).slice(0, 3), s = near[Math.min(near.length - 1, Math.floor(this.rand() * near.length))];
    this.left = this.left.filter((q) => q !== s); return (this.last = s);
  }
}
