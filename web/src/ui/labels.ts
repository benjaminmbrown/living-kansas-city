import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h } from './dom.ts';
import { pick, type Opens } from '../live/community.ts';

export interface Place { n: string; x: number; z: number; rank: number; cls: string; lo: number; hi: number; pad?: number; /** a name that opens a card */ open?: Opens; /** while this says so, it is not written */ off?: () => boolean }
/** What lies over the map, wherever this screen puts it: no name is written under these. */
const COVERS = '.mast, .rail, .feat, .sharebar, .feedbox, .status, .panel, .drawer';
/** Cartographic lettering: a small pool of DOM labels placed by priority with collision avoidance. */
export class Labels {
  el = h('div', { class: 'labels', 'aria-hidden': 'true' }); private pool: { e: HTMLDivElement; id: string; a: number }[] = []; private list: Place[] = []; private more: Place[] = []; on = true; /** names written at once */ most = 44; private tick = 0; private cur = new Map<string, HTMLDivElement>(); private widths = new Map<string, number>();
  constructor(private en: Engine) {}
  private over: HTMLDivElement | null = null;
  /**
   * The name that opens a card at a point on the map, if one is showing there. The lettering itself takes no pointer events, so a
   * drag, wheel or pinch that starts on a name still moves the map: the map's own click asks here. Keyboards reach them by search.
   */
  hit(x: number, y: number, coarse: boolean): Place | null {
    if (!this.on || document.body.classList.contains('ambient') || document.body.classList.contains('bare')) return null;
    const boxes = [...this.cur].flatMap(([id, e]) => { const p: Place = (e as any).p, q = (e as any).q; return p.open && q && e.classList.contains('in') ? [{ x: q[0], y: q[1], w: this.widths.get(id) ?? 0, h: 18, p, e }] : []; });
    return pick(boxes, x, y, coarse)?.p ?? null;
  }
  hover(p: Place | null) { const e = p ? [...this.cur.values()].find((d) => (d as any).p === p) ?? null : null; if (e === this.over) return; this.over?.classList.remove('hov'); e?.classList.add('hov'); this.over = e; }
  set(list: Place[]) { this.list = [...list, ...this.more].sort((a, b) => a.rank - b.rank); }
  /** Names that arrive after the rest, or before it. */
  add(list: Place[]) { this.more.push(...list); this.list = [...this.list, ...list].sort((a, b) => a.rank - b.rank); }
  private few: Place[] = []; private fewAt = { of: null as Place[] | null, x: 0, z: 0, mpp: 0, n: 0 };
  /** The names that may be written in the next second, in their order: of tens of thousands only those near enough and of the right size. Generous, as `update` decides. */
  private close(mpp: number, eye: THREE.Vector3): Place[] {
    const w = this.fewAt, rig = this.en.rig, far = rig.free ? rig.sees : rig.pose.dist * 2.1, give = far * 0.25 + 60; if (w.of === this.list && ++w.n < 10 && Math.abs(mpp / w.mpp - 1) < 0.15 && Math.hypot(eye.x - w.x, eye.z - w.z) < give * 0.6) return this.few;
    this.fewAt = { of: this.list, x: eye.x, z: eye.z, mpp, n: 0 }; const R = far * 1.2 + give; return (this.few = this.list.filter((p) => mpp * 1.2 >= p.lo && mpp * 0.8 <= p.hi && Math.abs(p.x - eye.x) < R && Math.abs(p.z - eye.z) < R));
  }
  /** names whose width on the page is not known yet */ private unread = new Set<string>();
  update() {
    const place0 = (this.tick + 1) % 6 === 0; const W = this.en.wide, H = this.en.high, cam = this.en.rig.cam, v = new THREE.Vector3(), mpp = this.en.mpp; this.el.style.opacity = this.on ? '1' : '0'; if (!this.on) return; const place = ++this.tick % 6 === 0, keep = new Set<string>(); const taken: [number, number, number, number][] = []; if (place0) for (const e of document.querySelectorAll(document.body.classList.contains('ambient') ? '.mast' : COVERS)) { const r = e.getBoundingClientRect(); if (r.width) taken.push([r.left, r.top, r.right, r.bottom]); }
    const pos = (p: Place) => { v.set(p.x, Math.max(0, this.en.city.height(p.x, p.z)) + (p.pad ?? 0), p.z); if (v.distanceTo(cam.position) > (this.en.rig.free ? this.en.rig.sees : this.en.rig.pose.dist * 2.1)) return null; v.project(cam); return v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05 ? null : ([((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as const); };
    if (place) { let n = 0; const born: [string, HTMLDivElement][] = []; for (const p of this.close(mpp, cam.position)) { if (n > this.most) break; if (mpp < p.lo || mpp > p.hi || p.off?.()) continue; const q = pos(p); if (!q) continue; const id = p.n + p.cls + p.x, w = (this.widths.get(id) ?? p.n.length * 7) / 2 + 12, hh = 11, b: [number, number, number, number] = [q[0] - w, q[1] - hh, q[0] + w, q[1] + hh]; if (taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue; taken.push(b); keep.add(id); n++; let e = this.cur.get(id); if (!e) { e = h('div', { class: 'lb ' + p.cls }, p.n); (e as any).p = p; this.cur.set(id, e); this.el.append(e); born.push([id, e]); requestAnimationFrame(() => e!.classList.add('in')); } else e.classList.add('in'); } for (const [id] of born) this.unread.add(id); if (this.unread.size && !this.en.rig.flying) { for (const id of this.unread) { const w = this.cur.get(id)?.offsetWidth; if (w) this.widths.set(id, w); } this.unread.clear(); } /* all at once, and not while the view flies: each read after a change lays the page out anew. Until then the width is a guess by the letters */ for (const [id, e] of this.cur) if (!keep.has(id)) { e.classList.remove('in'); if (!(e as any).dead) { (e as any).dead = 1; setTimeout(() => { (e as any).dead = 0; if (!e.classList.contains('in')) { e.remove(); this.cur.delete(id); } }, 450); } } }
    for (const e of this.cur.values()) { const q = pos((e as any).p); (e as any).q = q; if (q) e.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px) translate(-50%,-50%)`; else e.classList.remove('in'); }
  }
}
