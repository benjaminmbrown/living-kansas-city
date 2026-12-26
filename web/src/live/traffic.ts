/**
 * How busy the simulated street traffic is, by the hour and the day. Assumed, not counted: a sharp peak towards the middle of the city on weekday mornings, a longer one
 * away from it in the afternoon, and on weekends one low hump around midday. Side streets see a car now and then at any hour; big roads slow down when they fill.
 */
const WEEKDAY = [0.08, 0.05, 0.04, 0.04, 0.08, 0.22, 0.6, 0.95, 0.88, 0.5, 0.42, 0.46, 0.52, 0.5, 0.54, 0.72, 0.94, 1, 0.72, 0.46, 0.34, 0.28, 0.2, 0.13];
const WEEKEND = [0.14, 0.09, 0.06, 0.04, 0.04, 0.07, 0.12, 0.2, 0.3, 0.42, 0.52, 0.58, 0.6, 0.6, 0.58, 0.56, 0.54, 0.52, 0.48, 0.42, 0.34, 0.28, 0.22, 0.16];
const at = (c: number[], h: number) => { const i = Math.floor(h), a = c[((i % 24) + 24) % 24]; return a + (c[(((i + 1) % 24) + 24) % 24] - a) * (h - i); };
const hump = (h: number, mid: number, half: number) => Math.max(0, 1 - ((h - mid) / half) ** 2);
export interface Busy { /** 0 to 1, how full the main roads are */ fill: number; /** 1 when most drive towards the middle of the city, -1 when away from it */ lean: number; /** how fast they go for their kind of road, 1 in light traffic: side streets, avenues, highways */ pace: [number, number, number] }
/** `hour` from 0 to 24 and `day` from 0 (Sunday), both by the city's own clock. */
export function busyAt(hour: number, day: number): Busy {
  const off = day === 0 || day === 6, fill = at(off ? WEEKEND : WEEKDAY, hour), jam = Math.max(0, fill - 0.6) / 0.4;
  return { fill, lean: off ? 0 : hump(hour, 7.8, 2.2) - hump(hour, 17, 2.8), pace: [1, 1 - 0.3 * jam, 1 - 0.42 * jam] };
}
