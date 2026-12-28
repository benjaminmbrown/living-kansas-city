/**
 * Made-up cattle, horses, bison and elk on the pastures around a city (city.json "herds", made by tools/bake/herds.py). The pastures are real, or assumed from the map; the animals
 * are not known, so the layer and every card say that they are simulated. Each grazes its way round a small circle by the clock, so everyone sees the same. Nothing
 * here gives light.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h21 } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { beast, beastOf, BEASTS } from './beasts.ts';
import { Seen } from './movers.ts';

/** 0 to 3 on pastures, from 4 on in a zoo, see beasts.ts */ export type Kind = number;
/** what each kind is called: one, and more than one */
export const KINDS: [string, string][] = [['cow', 'cattle'], ['horse', 'horses'], ['bison', 'bison'], ['elk', 'elk'], ...BEASTS.map((b) => b.names)];
/** [x, z, a number of its own, 0 cattle, 1 horses, 2 bison or 3 elk, 1 if the pasture is mapped and 0 if assumed (in a zoo: if the map names the kind), square metres, town, day of the last edit as yyyymmdd, for each animal: metres east and south and the radius of its circle, in tenths, and in a zoo what the map calls the place] */
export type HerdRow = [number, number, number, Kind, 0 | 1, number, number, number, number[], string?];
export interface HerdFile { asOf: string; towns: string[]; herds: HerdRow[] }
/** The coats, each with how common it is; the parts of a model are named after them: body, head and leg. */
export const COATS: [string, number][][] = [[['angus', 0.62], ['baldy', 0.8], ['hereford', 1]], [['bay', 0.5], ['chestnut', 0.8], ['gray', 1]], [['bison', 1]], [['elkbull', 0.25], ['elkcow', 1]], ...BEASTS.map((b) => b.coats)];
/** Where the neck and the four legs are joined to the body: height and metres ahead of the middle, and half the distance between the legs. */
const JOIN: { neck: readonly number[]; legs: readonly number[]; wide: number; two?: true }[] = [{ neck: [1.16, 0.86], legs: [0.72, 0.68, -0.72], wide: 0.24 }, { neck: [1.32, 0.78], legs: [0.88, 0.66, -0.7], wide: 0.2 }, { neck: [1.16, 1.06], legs: [0.68, 0.72, -0.78], wide: 0.24 }, { neck: [1.36, 0.8], legs: [0.92, 0.66, -0.7], wide: 0.19 }, ...BEASTS];

/** how far the neck is turned down to graze, and how far it comes up again */
const BOW: number[][] = [[-0.9, 1.05], [-0.98, 1.55], [-0.62, 0.5], [-0.98, 1.6], ...BEASTS.map((b) => b.bow)];

/** What an animal is doing: how far it has come round its circle in radians, how far its head is lifted (0 grazing, 1 up) and how its legs swing. */
export function grazing(t: number, own: number, r: number): { round: number; up: number; stride: number } {
  const P = 13 + own * 11, step = 0.7 + own * 0.6, k = t / P + own * 97, n = Math.floor(k), u = k - n, S = (a: number, b: number) => { const q = Math.min(1, Math.max(0, (u - a) / (b - a))); return q * q * (3 - 2 * q); };
  const walk = S(0, 0.3), looks = h21(n % 9973, Math.floor(own * 1000)) < 0.3; return { round: ((n + walk) * step) / r, up: looks ? S(0.38, 0.48) - S(0.8, 0.92) : 0, stride: u < 0.3 ? Math.sin(walk * Math.PI * 4) * 0.32 : 0 };
}
export const coat = (kind: Kind, own: number) => COATS[kind].find(([, upto]) => own < upto)?.[0] ?? COATS[kind][0][0];
/** The rows of a herd's card. */
export function herdRows(f: HerdFile, i: number, metric = false): [string, string][] {
  if (f.herds[i][3] > 3 || f.herds[i][9]) { const [, , , kind, sure, , at, d, l] = f.herds[i], n = l.length / 3, day = new Date(Date.UTC(Math.floor(d / 1e4), (Math.floor(d / 100) % 100) - 1, d % 100)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }); return [['At', f.towns[at]], ['Animals', `Simulated: ${n} ${KINDS[kind][n > 1 ? 1 : 0]}. ${sure ? 'The map says they are kept here, not how many, where they stand or whether they are out today' : `The farm says that it keeps ${KINDS[kind][1]}. Which pen is theirs and how many there are is a guess`}`], ['From', sure ? 'OpenStreetMap' : 'The pen: OpenStreetMap or an aerial picture. The kind: the farm\'s own page'], ['Last updated', day]]; }
  const [, , , kind, sure, m2, town, d, l] = f.herds[i], size = metric ? `${(m2 / 1e4).toFixed(1)} ha` : m2 < 3000 ? 'A pen of less than an acre' : m2 < 6070 ? 'About an acre' : `About ${Math.round(m2 / 4046.86)} acres`, day = new Date(Date.UTC(Math.floor(d / 1e4), (Math.floor(d / 100) % 100) - 1, d % 100)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
  return [['City', f.towns[town]], ['Animals', `Simulated: ${l.length / 3} ${KINDS[kind][kind && l.length <= 3 ? 0 : 1]}. ${kind > 1 ? 'The map says they are kept here, not how many or where they stand' : 'Nobody reports what is really here'}`], ['Pasture', kind > 1 ? `Mapped as ground where ${KINDS[kind][1]} are kept` : sure ? (kind ? 'Mapped as pasture or a place where horses are kept' : 'Mapped as pasture') : 'Assumed: a meadow beside a farmyard'], ['Size', size], ['Last updated', day]];
}

/** metres per pixel beyond which an animal is too small to draw */
const FAR = 1.1;
export class Herds {
  movers = new Seen('herds');
  group = new THREE.Group(); count = 0; file: HerdFile | null = null; hover = -1; private batch = new Map<string, Batch>(); /** where the animals drawn last stand: x, y, z and herd */ private at: number[] = [];
  private M = new THREE.Matrix4(); private P = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private T = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private W = new THREE.Color('#ffffff');
  constructor(private en: Engine, private on: () => boolean, private zoo: () => boolean, /** the time to show in ms */ private clock: () => number) { this.group.visible = false; en.scene.add(this.group); }
  load(f: HerdFile) { if (!this.file) { this.file = f; return; } const n = this.file.towns.length; this.file = { ...this.file, towns: [...this.file.towns, ...f.towns], herds: [...this.file.herds, ...f.herds.map((h) => { const c = [...h] as HerdRow; c[6] += n; return c; })] }; }
  private kind = 0; private add(k: string, m: THREE.Matrix4, own: number, lit: number) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(beastOf(this.kind) ? beast(this.kind, k.replace(/(head|leg)$/, ''), /(head|leg)$/.exec(k)?.[0] ?? '') : MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); b.add(m, this.W, own, lit); }
  /** A part joined to the body `up` metres high and `ahead` of the middle, turned up by `turn`. */
  private part(k: string, x: number, up: number, ahead: number, turn: number, own: number, lit: number) { this.P.compose(this.V.set(x, up, -ahead), this.T.setFromAxisAngle(SIDE, turn), ONE).premultiply(this.M); this.add(k, this.P, own, lit); }
  update() {
    const en = this.en, c = en.city, p = en.rig.pose, more = c.more, wild = this.on(), kept = this.zoo(), show = !!this.file && (wild || kept) && !!c.heightData && en.mpp < FAR * more; this.group.visible = show; this.count = 0; this.at.length = 0; this.movers.clear(); if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    const t = this.clock() / 1000, reach = Math.min(2500 * more, p.dist * 1.6 + 200);
    this.file!.herds.forEach(([hx, hz, id, kind, , , , , l, at], i) => {
      if (Math.abs(hx - p.x) > reach + 1200 || Math.abs(hz - p.z) > reach + 1200) return; if (!(kind > 3 || at ? kept : wild)) return; this.kind = kind; const J = JOIN[kind], lit = i === this.hover ? 1 : 0;
      for (let k = 0; k < l.length; k += 3) {
        const r = l[k + 2] / 10, cx = hx + l[k] / 10, cz = hz + l[k + 1] / 10; if (Math.abs(cx - p.x) > reach || Math.abs(cz - p.z) > reach) continue;
        const own = h21(id, k + 1), way = h21(id, k + 2) < 0.5 ? 1 : -1, { round, up, stride } = grazing(t, own, r), a = own * 40 + way * round, x = cx + Math.sin(a) * r, z = cz - Math.cos(a) * r, head = a + (way * Math.PI) / 2, s = Math.sin(head), n = Math.cos(head), y = Math.max(0, c.height(x, z));
        this.E.set(Math.atan2(c.height(x + s, z - n) - c.height(x - s, z + n), 2), -head, 0); const big = 0.88 + h21(id, k + 3) * 0.2; this.M.compose(this.V.set(x, y, z), this.Q.setFromEuler(this.E), this.S.setScalar(big));
        const m = coat(kind, h21(id, k + 4)); this.add(m, this.M, own, lit); this.part(m + 'head', 0, J.neck[0], J.neck[1], BOW[kind][0] + up * BOW[kind][1], own, lit);
        for (const side of [-1, 1]) for (const q of J.two ? ([1] as const) : ([1, 2] as const)) this.part(m + 'leg', side * J.wide, J.legs[0], J.legs[q], stride * side * (q === 1 ? 1 : -1), own, lit);
        this.at.push(x, y + 0.9, z, i); this.movers.add(i * 1000 + k, x, y + 0.9, z, 2.4, 'Animal', 0, 0, i); this.count++;
      }
    });
    for (const b of this.batch.values()) b.flush();
  }
  /** The herd of the animal at a point of the screen, or -1. */
  pick(px: number, py: number, w: number, h: number): number {
    if (!this.group.visible) return -1; let best = -1, d0 = Math.max(9, 1.3 / this.en.mpp);
    for (let i = 0; i < this.at.length; i += 4) { const v = this.V.set(this.at[i], this.at[i + 1], this.at[i + 2]).project(this.en.rig.cam); if (v.z > 1) continue; const d = Math.hypot(((v.x + 1) / 2) * w - px, ((1 - v.y) / 2) * h - py); if (d < d0) { d0 = d; best = this.at[i + 3]; } }
    return best;
  }
}
const SIDE = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);
