import type { Engine } from '../engine/engine.ts';
import * as THREE from 'three';

/**
 * Kinds of place, for the search: "skate park" offers every skate park the map knows. Picking one fits them all in view, marks each with a
 * pin and lists them. This file sorts places into kinds, finds the kind that was typed, works out the view, and draws the pins on a canvas
 * of their own over the map, so that they show in the same colour by day and night and over any building.
 */
export interface Spot { name: string; sub: string; x: number; z: number; open: () => void }
export interface Raw extends Spot { /** what it is, as its card says */ kind: string; /** how many of them it stands for */ many?: number; /** has no name of its own, so another with the same words is another place */ plain?: boolean }
export interface Kind { name: string; spots: Spot[] }

const COURT = /^(tennis|pickleball|basketball|volleyball|sand volleyball|futsal)$/i, cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** OpenStreetMap's word, where it is not what people say */
const SAID: Record<string, string> = { 'city or town hall': 'City hall', police: 'Police station', government: 'Government office', cinema: 'Movie theater', 'off-leash dog area': 'Dog park', aerodrome: 'Airport', 'sports centre': 'Sports center', 'arts centre': 'Arts center', gallery: 'Art gallery', building: 'Historic building', ruins: 'Historic ruins' };
/** What people type for a kind that goes by another name on the map. */
const ALSO: Record<string, string> = { church: 'place of worship', temple: 'place of worship', synagogue: 'place of worship', mosque: 'place of worship', cinema: 'movie theater', 'movie theatre': 'movie theater', theatre: 'theater', 'dog run': 'dog park', apartment: 'apartment or condo complex', condo: 'apartment or condo complex', statue: 'public art', sculpture: 'public art', mural: 'public art', 'ball field': 'baseball field', 'ball diamond': 'baseball field', frisbee: 'disc golf course', 'frisbee golf': 'disc golf course', putt: 'mini golf', 'putt putt': 'mini golf', 'miniature golf': 'mini golf', 'football pitch': 'football field', 'town hall': 'city hall', sheriff: 'police station', 'power station': 'power plant', 'sewage plant': 'wastewater treatment plant', firehouse: 'fire station', 'water plant': 'water treatment plant', gokart: 'go-kart track', 'go kart': 'go-kart track', bowling: 'bowling alley' };

/** The kinds a place is of: a field marked for two sports is both. */
export function kindsOf(type: string): string[] {
  const t = type.trim(); if (!t) return []; const said = SAID[t.toLowerCase()]; if (said) return [said];
  const m = /^(.+?) (field|court)$/i.exec(t), parts = m ? m[1].split(/\s*(?:,|&|\band\b)\s*/).filter(Boolean) : []; return m && parts.length > 1 ? parts.map((p) => `${cap(p)} ${COURT.test(p) ? 'court' : 'field'}`) : [cap(t)];
}
/** More than one: "Libraries", "Places of worship", "Skate parks". */
export function plural(n: string): string {
  const of = /^(\w+)( of .+)$/.exec(n); if (of) return plural(of[1]) + of[2];
  if (/(s|golf|climbing|throwing|art|parking|tag|paintball|water)$/i.test(n) && !/(bus|glass)$/i.test(n)) return n; return /[^aeiou]y$/.test(n) ? n.slice(0, -1) + 'ies' : /(ch|sh|x|s)$/.test(n) ? n + 'es' : n + 's';
}
/** Places by kind. Those of one kind within 60 m of each other are one spot, such as a row of tennis courts, and so is one name from two lists. */
export function sortKinds(all: Raw[]): Map<string, Kind> {
  const by = new Map<string, Raw[]>(); for (const r of all) for (const k of kindsOf(r.kind)) (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  const out = new Map<string, Kind>();
  for (const [name, l] of by) {
    const grid = new Map<string, Spot[]>(), named = new Map<string, Spot[]>(), spots: Spot[] = [], S = 60;
    for (const r of l.sort((a, b) => (b.many ?? 1) - (a.many ?? 1))) {
      const i = Math.floor(r.x / S), j = Math.floor(r.z / S); let one = false; for (let a = -1; a < 2 && !one; a++) for (let b = -1; b < 2 && !one; b++) one = !!grid.get(`${i + a},${j + b}`)?.some((s) => Math.hypot(s.x - r.x, s.z - r.z) < S);
      const same = named.get(r.name) ?? []; if (one || (!r.plain && same.some((s) => Math.hypot(s.x - r.x, s.z - r.z) < 1500))) continue;
      const s: Spot = { name: r.name, sub: r.sub, x: r.x, z: r.z, open: r.open }; spots.push(s); named.set(r.name, [...same, s]); const k = `${i},${j}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(s);
    }
    out.set(name, { name, spots });
  }
  return out;
}
const one = (w: string) => (/ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + 'y' : /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : /[^su]s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w), base = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(one).join(' ');
/** The kinds that were typed, best first: "skateparks" and "Skate park" are the same. 3: the whole name or its first whole words, 2: how it starts, 1: how a word in it starts. */
export function typed(q: string, kinds: Iterable<Kind>): { kind: Kind; w: number }[] {
  const b = base(q); if (b.replace(/ /g, '').length < 3) return []; const also = ALSO[b] ? base(ALSO[b]) : null, tight = b.replace(/ /g, ''), out: { kind: Kind; w: number }[] = [];
  for (const kind of kinds) { const n = base(kind.name), w = n === b || n === also || n.startsWith(b + ' ') || n.replace(/ /g, '') === tight ? 3 : n.startsWith(b) || n.replace(/ /g, '').startsWith(tight) ? 2 : n.includes(' ' + b) ? 1 : 0; if (w && kind.spots.length) out.push({ kind, w }); }
  return out.sort((x, y) => y.w - x.w || +(base(y.kind.name) === b) - +(base(x.kind.name) === b) || y.kind.spots.length - x.kind.spots.length);
}
/** farther than a visitor can zoom, for a phone held upright; past it the city is a speck */
const FARTHEST = 420000;
/** Where to look from, straight north, to have all of them in view: `right` pixels on the right and `top` above are covered by something. */
export function fit(l: { x: number; z: number }[], W: number, H: number, fov: number, right = 0, top = 0): { x: number; z: number; dist: number; az: number; tilt: number } {
  const tilt = 72, s = Math.sin((tilt * Math.PI) / 180), t = Math.tan((fov * Math.PI) / 360); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of l) { a = Math.min(a, p.x); b = Math.min(b, p.z); c = Math.max(c, p.x); d = Math.max(d, p.z); }
  const co = Math.cos((tilt * Math.PI) / 180), L = 24, T = top + 24, w = Math.max(120, W - right - 2 * L), h = Math.max(120, H - T - L);
  let dist = Math.max(1400, (Math.max((c - a) / w, ((d - b) * s) / h) * H) / (2 * t)), x = 0, z = 0;
  // the near edge looks larger than the far one, so step back until every corner is inside
  for (let i = 0; i < 80; i++) {
    const mpp = (2 * dist * t) / H; x = (a + c) / 2 + (right / 2) * mpp; z = (b + d) / 2 - ((T - L) / 2) * (mpp / s);
    if (dist >= FARTHEST || [a, c].every((X) => [b, d].every((Z) => { const k = H / 2 / ((dist - (Z - z) * co) * t), px = W / 2 + (X - x) * k, py = H / 2 + (Z - z) * s * k; return px >= L && px <= W - right - L && py >= T && py <= H - L; }))) break; dist *= 1.03;
  }
  // as far out as the map goes, a narrow screen may still not hold them all: then the middle one of them is in the middle
  if (dist >= FARTHEST) { const mid = (q: number[]) => q.sort((i, j) => i - j)[q.length >> 1], mpp = (2 * FARTHEST * t) / H; x = mid(l.map((p) => p.x)) + (right / 2) * mpp; z = mid(l.map((p) => p.z)) - ((T - L) / 2) * (mpp / s); }
  return { x, z, dist: Math.min(FARTHEST, dist), az: 0, tilt };
}
export class Pins {
  kind: Kind | null = null; over: Spot | null = null; picked: Spot | null = null; private el = document.createElement('canvas'); private at: { s: Spot; y: number; px: number; py: number; on: boolean }[] = []; private v = new THREE.Vector3(); private drawn = '';
  constructor(private en: Engine, before: Element) { this.el.className = 'pins'; this.el.hidden = true; this.el.setAttribute('aria-hidden', 'true'); before.before(this.el); }
  show(k: Kind | null) { this.kind = k; this.over = this.picked = null; this.drawn = ''; this.el.hidden = !k; this.at = (k?.spots ?? []).map((s) => ({ s, y: Math.max(0, this.en.city.height(s.x, s.z)) + 3, px: 0, py: 0, on: false })); }
  /** The pin under a point on the screen, the nearest if several are. */
  hit(x: number, y: number, far = 11): Spot | null { let best: Spot | null = null, d = far; for (const p of this.at) if (p.on) { const q = Math.hypot(p.px - x, p.py - y); if (q < d) { d = q; best = p.s; } } return best; }
  update() {
    if (!this.kind) return; const cam = this.en.rig.cam, c = this.en.r.domElement, W = c.clientWidth, H = c.clientHeight, D = Math.min(2, devicePixelRatio || 1), key = [...cam.matrixWorld.elements, ...cam.projectionMatrix.elements].map((n) => n.toFixed(4)).join() + `${W},${H},${this.at.findIndex((p) => p.s === this.over)},${this.at.findIndex((p) => p.s === this.picked)}`; if (key === this.drawn) return; this.drawn = key;
    if (this.el.width !== W * D || this.el.height !== H * D) { this.el.width = W * D; this.el.height = H * D; } const g = this.el.getContext('2d')!; g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
    let n = 0; for (const p of this.at) { this.v.set(p.s.x, p.y, p.s.z).project(cam); p.px = ((this.v.x + 1) / 2) * W; p.py = ((1 - this.v.y) / 2) * H; p.on = this.v.z < 1 && p.px > -20 && p.py > -20 && p.px < W + 20 && p.py < H + 20; if (p.on) n++; }
    const r = n > 400 ? 4.5 : n > 120 ? 6 : 7.5, dot = (x: number, y: number, q: number, fill: string) => { g.beginPath(); g.arc(x, y, q + 3.5, 0, 7); g.fillStyle = 'rgba(16,18,22,.82)'; g.fill(); g.beginPath(); g.arc(x, y, q + 1.6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(x, y, q, 0, 7); g.fillStyle = fill; g.fill(); };
    const top = (p: { s: Spot }) => p.s === this.over || p.s === this.picked; for (const p of this.at) if (p.on && !top(p)) dot(p.px, p.py, r, '#ff8a1f');
    for (const p of this.at) if (p.on && top(p)) { dot(p.px, p.py, r + 3, '#ffd23f'); g.font = '600 13px system-ui, sans-serif'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(16,18,22,.9)'; g.fillStyle = '#fff'; g.textBaseline = 'middle'; const wide = g.measureText(p.s.name).width, x = p.px + r + 12 + wide > W - 8 ? p.px - r - 12 - wide : p.px + r + 12; g.strokeText(p.s.name, x, p.py); g.fillText(p.s.name, x, p.py); }
  }
}
