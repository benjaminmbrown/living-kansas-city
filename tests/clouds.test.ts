import { describe, expect, it } from 'vitest';
import { agrees, cover, echo, storm, usable, type CloudFeed } from '../web/src/live/clouds.ts';
import { relayList } from '../server/src/core/relay.ts';

const NOW = Date.UTC(2026, 11, 22, 19, 30);
const grey: [number, number][] = [[250, 257.4], [238, 259.4], [103, 279.2], [93, 283.1], [78, 287], [6, 298.9]];
const feed: CloudFeed = { url: 'https://sat.example/wms?BBOX=1&scan=1', t: NOW - 4 * 60e3, maxAgeMs: 30 * 60e3, bounds: { west: -96, south: 38, east: -93, north: 40 }, grey };
/** a 40 x 40 picture of one colour */
const flat = (r: number, g = r, b = r, a = 255) => Uint8ClampedArray.from({ length: 6400 }, (_, i) => [r, g, b, a][i % 4]);
const at = (rgba: Uint8ClampedArray, airC: number) => cover(rgba, 40, 40, grey, airC)?.[820];

describe('satellite clouds', () => {
  it('is used only when the picture is recent: a city without the feed, or an old one, keeps the drawn clouds', () => {
    expect(usable(feed, NOW)).toBe(true);
    expect(usable(undefined, NOW)).toBe(false);
    expect(usable(feed, feed.t + 30 * 60e3 + 1)).toBe(false);
  });
  it('calls cloud what is well below the air temperature, not simply what is pale', () => {
    // grey 133 is about 275 K, the overcast of 2026-12-22 under 18 C air; grey 94 about 283 K, the clear ground beside it
    expect(at(flat(133), 18)).toBeGreaterThan(180);
    expect(at(flat(94), 18)).toBeLessThan(30);
    // the same 275 K under freezing air is the ground itself
    expect(at(flat(133), 0)).toBe(0);
    expect(at(flat(0, 25, 229), 18)).toBe(255); // the colored, coldest tops
  });
  it('does not read the dark greys as cloud on a warm day, when hot ground repeats them', () => {
    expect(at(flat(60), 30)).toBe(0);
    expect(at(flat(60), 18)).toBe(0);
    expect(at(flat(180), 30)).toBe(255);
    // and it fades with the temperature rather than switching, so a degree does not blink the sky clear
    const [a, b, c] = [18, 20, 22].map((t) => at(flat(113), t)!);
    expect(a).toBeGreaterThan(b); expect(b).toBeGreaterThan(c); expect(c).toBeGreaterThan(0);
  });
  it('tells a storm from plain overcast, which are both full cloud', () => {
    const b = feed.bounds, deep = (p: Uint8ClampedArray) => storm(p, 40, 40, grey, 12, b)[820];
    expect(at(flat(133), 18)! > 180 && at(flat(0, 255, 0), 18)! > 180).toBe(true);
    expect(deep(flat(133))).toBeLessThan(20); expect(deep(flat(0, 255, 0))).toBeGreaterThan(120);
  });
  it('puts deep cloud over the rain and only there, on the ground the radar covers', () => {
    // radar over the eastern half only; heavy (red) in its north, nothing in its south
    const rgba = new Uint8ClampedArray(20 * 20 * 4); for (let i = 0; i < 200; i++) rgba.set([220, 0, 0, 255], i * 4);
    const d = storm(flat(133), 40, 40, grey, 12, feed.bounds, { rgba, w: 20, h: 20, bounds: { ...feed.bounds, west: (feed.bounds.west + feed.bounds.east) / 2 } });
    const v = (x: number, y: number) => d[y * 40 + x];
    expect(v(30, 8)).toBeGreaterThan(220); expect(v(30, 32)).toBeLessThan(20); expect(v(8, 8)).toBeLessThan(20);
  });
  it('lets the rain lead where there is radar: a cold top without rain under it stays a thin veil', () => {
    const cold = flat(0, 255, 0), dry = { rgba: new Uint8ClampedArray(1600), w: 20, h: 20, bounds: feed.bounds };
    expect(storm(cold, 40, 40, grey, 12, feed.bounds, dry)[820]).toBeLessThan(storm(cold, 40, 40, grey, 12, feed.bounds)[820] / 2);
  });
  it('reads heavier rain as deeper cloud along the radar colours', () => {
    const v = [[0, 0, 0, 0], [80, 130, 190, 255], [15, 183, 20, 255], [9, 111, 12, 255], [255, 220, 0, 255], [255, 120, 0, 255], [210, 0, 0, 255], [255, 120, 255, 255]].map(([r, g, b, a]) => echo(r, g, b, a));
    expect(v).toEqual([...v].sort((a, b) => a - b)); expect(new Set(v).size).toBe(v.length); expect(v[0]).toBe(0);
  });
  it('rejects a blank picture instead of showing a clear sky', () => {
    expect(cover(flat(0, 0, 0, 0), 40, 40, grey, 18)).toBeNull();
  });
  it('gives way when it contradicts the observed sky over the middle of the map', () => {
    const none = new Uint8Array(1600), full = new Uint8Array(1600).fill(255);
    expect(agrees(none, 40, 40, 0.5, 0.5, 1)).toBe(false); // overcast that infrared cannot see
    expect(agrees(full, 40, 40, 0.5, 0.5, 0)).toBe(false); // cold ground passing for cloud
    expect(agrees(full, 40, 40, 0.5, 0.5, 0.75)).toBe(true);
    expect(agrees(none, 40, 40, 0.5, 0.5, 0.2)).toBe(true);
    expect(agrees(none, 40, 40, 0.5, 0.5, undefined)).toBe(true);
  });
  it('lets the relay fetch exactly the picture the feed names, and nothing near it', () => {
    const ok = relayList([], undefined, feed);
    expect(ok(feed.url)).toBe(true);
    for (const u of [feed.url.replace('BBOX=1', 'BBOX=2'), feed.url + '&LAYERS=x', feed.url.replace('&scan=1', ''), 'https://sat.example/wms?', 'https://sat.example/']) expect(ok(u)).toBe(false);
    expect(relayList([], undefined, undefined)(feed.url)).toBe(false);
    expect(relayList([], undefined, { url: 'http://sat.example/x' })('http://sat.example/x')).toBe(false);
  });
  it('still relays radar tiles under their template, and camera pictures', () => {
    const ok = relayList([{ props: { image: 'https://cam.example/1.jpg' } } as any], { url: 'https://r.example/now.png', tiles: '', template: 'https://r.example/tiles/{z}/{x}.png', frames: [{ url: 'https://r.example/old.png' }] }, undefined);
    for (const u of ['https://cam.example/1.jpg', 'https://r.example/now.png', 'https://r.example/old.png', 'https://r.example/tiles/5/7.png']) expect(ok(u)).toBe(true);
    expect(ok('https://r.example/tiles/../secret')).toBe(false);
  });
});
