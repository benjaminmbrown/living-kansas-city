import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { EFFECTS } from '../engine/effects.ts';
import type { Clock } from './clock.ts';
import { h, svg } from './dom.ts';

/** What the map is doing just now, in words for a screenshot: everything needed to stand at the same spot and see the same. */
export interface Seen { view: string; eye: [x: number, z: number, up: number]; dist: number; tilt: number; az: number; fov: number; mpp: number; free: boolean; when: string; fps: number; ms: number; tier: string; reach: number; size: [number, number]; scale: number; tris: number; calls: number; plants: { near: number; mid: number; lean: number; far: number }; ring: number; effects: string; build: string; gpu: string }
const n0 = (v: number) => Math.round(v).toLocaleString('en-US');
export function detailLines(s: Seen): [string, string][] {
  const p = s.plants, any = p.near + p.mid + p.lean + p.far > 0;
  return [
    ['View', `#${s.view}`],
    ['Eye', `${n0(s.eye[0])}, ${n0(s.eye[1])}, ${s.eye[2] < 100 ? s.eye[2].toFixed(1) : n0(s.eye[2])} m over the ground${s.free ? ', free look' : ''}`],
    ['Camera', `${n0(s.dist)} m away, tilt ${s.tilt.toFixed(1)}\u00b0, facing ${Math.round(((s.az % 360) + 360) % 360)}\u00b0, lens ${s.fov.toFixed(0)}\u00b0`],
    ['Scale', `${s.mpp < 1 ? `${(s.mpp * 100).toFixed(1)} cm` : `${s.mpp.toFixed(1)} m`} a pixel`],
    ['Light', s.when],
    ['Speed', `${n0(s.fps)} fps, ${s.ms.toFixed(1)} ms a frame`],
    ['Drawn', `${(s.tris / 1e6).toFixed(1)} M triangles, ${n0(s.calls)} calls`],
    ['Quality', `${s.tier}, detail distance ${s.reach}, ${s.size[0]} \u00d7 ${s.size[1]} at ${Math.round(s.scale * 100)}%`],
    ['Crops', any ? `plants to ${n0(s.ring)} m; squares: ${p.near} full, ${p.mid} simpler, ${p.lean} outline, ${p.far} one for three` : 'flat layers only'],
    ...(s.effects ? [['Effects', s.effects] as [string, string]] : []),
    ['Version', [s.build, s.gpu].filter(Boolean).join(', ')],
  ];
}
function seen(en: Engine, clock: Clock, ring: number): Seen {
  const c = en.rig.cam, p = en.rig.pose, i = en.r.info.render, x = en.post.fx, w = (clock as any).preview ?? '';
  return { view: en.rig.address(), eye: [c.position.x, c.position.z, c.position.y - en.city.height(c.position.x, c.position.z)], dist: p.dist, tilt: p.tilt, az: p.az, fov: c.fov, mpp: en.mpp, free: en.rig.free,
    when: `${U.uHour.value.toFixed(1)} h${clock.day != null ? `, day ${clock.day}` : ''}${clock.season ? `, ${clock.season}` : ''}${w ? `, ${w}` : ''}`, fps: en.fps, ms: en.frameMs, tier: en.tier, reach: en.city.chosen, size: [en.canvas.clientWidth, en.canvas.clientHeight], scale: en.scale, tris: i.triangles, calls: i.calls,
    plants: en.city.standing?.drawn ?? { near: 0, mid: 0, lean: 0, far: 0 }, ring, effects: EFFECTS.filter((e) => Math.abs(x[e.id] - e.usual) > 0.001).map((e) => `${e.name} ${Math.round(x[e.id] * 100)}%`).join(', '), build: document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src.match(/index-([\w-]+)\.js/)?.[1] ?? 'local', gpu: en.gpu.replace(/^ANGLE \([^,]*, */, '').replace(/ Direct3D.*$|\)$/, '') };
}
/** The small button under the title and what it opens, kept open for the next visit if it was left so. */
export function details(en: Engine, clock: Clock, ring: () => number, open: boolean, keep: (open: boolean) => void): HTMLElement {
  const list = h('dl', { id: 'dbg-l' }), said = h('span', { role: 'status' }), text = () => detailLines(seen(en, clock, ring())).map(([k, v]) => `${k}: ${v}`).join('\n');
  const copy = h('button', { onclick: () => { navigator.clipboard?.writeText(text()).then(() => { said.textContent = 'Copied'; setTimeout(() => (said.textContent = ''), 1500); }, () => { said.textContent = 'Could not copy'; }); } }, 'Copy'), box = h('div', { class: 'dbg-b' }, list, copy, ' ', said);
  const b = h('button', { class: 'dbg-i', 'data-use': 'details', title: 'View details', 'aria-label': 'View details', 'aria-controls': 'dbg-l', onclick: () => set(!!box.hidden) }, svg('M4 19V5M4 19h16M8 15l3-4 3 2 5-7', 15)), el = h('div', { class: 'dbg' }, b, box); let timer = 0;
  const draw = () => { const l = detailLines(seen(en, clock, ring())); if (list.childElementCount !== l.length * 2) list.replaceChildren(...l.flatMap(([k]) => [h('dt', {}, k), h('dd', {})])); l.forEach(([k, v], i) => { const t = list.children[i * 2], d = list.children[i * 2 + 1]; if (t.textContent !== k) t.textContent = k; if (d.textContent !== v) d.textContent = v; }); };
  const set = (on: boolean, first = false) => { box.hidden = !on; b.setAttribute('aria-expanded', String(on)); clearInterval(timer); if (on) { if (!first) draw(); timer = window.setInterval(draw, 250); } if (!first) keep(on); };
  set(open, true); return el;
}
