/**
 * How a visit went: how long the city took to open, whether it runs smoothly, how long someone stays, and why it could not open.
 * Counted only where city.json says `"visits": true` beside Umami's settings, which a city should do once its privacy page
 * mentions it. In bands and fixed words, like everything else (see counted.ts).
 */
import { CITY } from '../../../shared/city.ts';
import { band } from './counted.ts';
import { track, onTrack } from './actions.ts';

export const visitsOn = () => CITY.analytics?.umami?.visits === true;
/** The city is on the screen. */
export function visitReady(arrived: 'front' | 'view' | 'item', now: () => { fps: number; tier: string }) {
  if (!visitsOn()) return; const t0 = performance.now(); track('ready', { seconds: band(t0 / 1000, [3, 6, 10, 20]), quality: now().tier, arrived });
  let first = false; onTrack((name) => { if (first || ['ready', 'stay', 'speed', 'first', 'enough'].includes(name)) return; first = true; track('first', { seconds: band((performance.now() - t0) / 1000, [10, 30, 60]), event: name }); });
  // time counts only while the page is looked at
  let shown = 0; const marks = [1, 3, 5, 10, 20, 40]; const timer = setInterval(() => { if (document.hidden) return; shown += 5; if (shown === 60) { const n = now(); track('speed', { fps: band(n.fps, [15, 30, 50]), quality: n.tier }); } if (shown >= marks[0] * 60) track('stay', { minutes: String(marks.shift()) }); if (!marks.length) clearInterval(timer); }, 5000);
  let told = false; const broke = () => { if (!told) { told = true; track('failed', { why: 'error' }); } }; addEventListener('error', (e) => { if ((e as ErrorEvent).error) broke(); }); addEventListener('unhandledrejection', broke);
}
