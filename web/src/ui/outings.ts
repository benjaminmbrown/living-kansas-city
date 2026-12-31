import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import type { Cars } from '../live/cars.ts';
import { MODES, Outing, Streets, type Mode } from '../live/outing.ts';
import { track } from './actions.ts';
import { h, svg } from './dom.ts';

const LABEL: Record<Mode, string> = { walk: 'Go on a walk', bike: 'Go on a bike ride', drive: 'Go on a drive' }, NOW: Record<Mode, string> = { walk: 'On a walk', bike: 'On a bike ride', drive: 'On a drive' };
const ICON: Record<Mode, string> = { walk: 'M13 5.500a1.600 1.600 0 1 0 0-3.200 1.600 1.600 0 0 0 0 3.200M12 8l-1 6 3.500 3 1 4.500M11 14l-2 3.500-3 3M12 8l-3.500 2-.5 3.500M12.500 9l2 2.500 3 .5', bike: 'M6 19a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM18 19a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM6 15.500l3.500-7h5l3.500 7M9.500 8.500l3 7 3-5M8 8.500h3M14.500 8.500V6h2.500', drive: 'M4 16v-3.500l2-5h12l2 5V16zM4 12.500h16M6.500 16v2.500M17.500 16v2.500M7 14.300h1.500M15.500 14.300H17' };
export const WALKER = ICON.walk;

/** The bar with which one sets out on a walk, a bike ride or a drive from what is in the middle of the picture, turns off, and comes back. The way itself is live/outing.ts. */
export class Outings {
  el = h('div', { class: 'outing', hidden: true, role: 'group', 'aria-label': 'Go through the streets yourself' }); private out: Outing | null = null; private wait = 0;
  private streets: Streets;
  constructor(private en: Engine, private cars: Cars | null, private say: (s: string, ms?: number) => void, /** closes what covers the map */ private clear: () => void) {
    this.streets = new Streets((x, z, r) => en.city.lanes(x, z, r)); en.rig.onRideOver = () => { const over = this.out?.over; this.out = null; if (this.cars) this.cars.driver = this.cars.walker = null; this.draw(); if (over) this.say('That is as far as the streets go.'); }; this.draw();
  }
  get mode(): Mode | null { return this.out?.mode ?? null; }
  get open() { return !this.el.hidden; }
  toggle(on = !!this.el.hidden) { if (on) this.clear(); else this.stop(); this.el.hidden = !on; document.getElementById('b-go')?.classList.toggle('on', on); document.getElementById('b-go')?.setAttribute('aria-pressed', String(on)); this.draw(); }
  private draw() {
    const m = this.mode; this.el.classList.toggle('under', !!m);
    this.el.replaceChildren(...(Object.keys(LABEL) as Mode[]).map((k) => h('button', { class: 'go' + (k === m ? ' on' : ''), 'aria-pressed': String(k === m), title: LABEL[k], 'aria-label': LABEL[k], onclick: () => this.go(k) }, svg(ICON[k]), h('span', {}, k === m ? NOW[k] : LABEL[k]))),
      ...(m ? [h('button', { class: 'turn', 'data-use': 'turn:left', title: 'Turn left at the next corner', 'aria-label': 'Turn left at the next corner', onclick: () => this.turn(-1) }, '\u2190'), h('button', { class: 'turn', 'data-use': 'turn:right', title: 'Turn right at the next corner', 'aria-label': 'Turn right at the next corner', onclick: () => this.turn(1) }, '\u2192'), h('button', { class: 'turn', 'data-use': 'turn:ahead', onclick: () => this.en.rig.ahead() }, 'Look ahead')] : []), h('button', { class: 'turn end', 'data-use': 'outing-end', onclick: () => this.toggle(false) }, m ? 'Stop' : 'Close'));
  }
  turn(way: -1 | 1) { if (!this.out) return; this.out.turn(way); this.say(way < 0 ? 'Left at the next corner.' : 'Right at the next corner.', 1800); }
  /** Back to the view from above, over where one is. */
  stop() { clearTimeout(this.wait); if (!this.out) return; const e = this.en.rig.cam.position, az = this.en.rig.pose.az; this.en.rig.look(false); this.en.rig.flyTo({ x: e.x, z: e.z, dist: 420, tilt: 38, az }, 1.8); }
  go(mode: Mode) {
    clearTimeout(this.wait); if (this.mode === mode) return; track('outing', { mode }); this.clear(); const { rig } = this.en, out = this.out, e = out ? rig.cam.position : null, x = e?.x ?? rig.pose.x, z = e?.z ?? rig.pose.z; if (!out && rig.pose.dist > 900) rig.flyTo({ dist: 600, tilt: 35 }, 2.2);
    const set = (left: number) => {
      const from = rig.pose.dist > 1200 && !rig.free ? null : this.streets.start(x, z, mode); if (!from) { if (left > 0) this.wait = window.setTimeout(() => set(left - 1), 300); else this.say('There is no street near here to set out on. Move the map and try again.', 4500); return; }
      const o = (this.out = new Outing(this.streets, mode, from)), eye = MODES[mode].eye; let red = false; const driver: Cars['driver'] = mode !== 'walk' ? { x: from.r.x[0], z: from.r.z[0], ux: 0, uz: 0, gap: Infinity, line: null } : null;
      if (this.cars) { o.free = this.cars.freeForMe; o.crossable = this.cars.crossable; if (mode === 'walk') o.light = this.cars.light; }
      rig.board((dt) => { if (driver) { if (mode === 'drive') o.gap = driver.gap; o.line = driver.line; o.clock = U.uTime.value; } const p = o.step(Math.min(dt, 0.1)); if (this.cars) this.cars.walker = o.crossing; if (o.red && !red) this.say('Waiting for the light.', 2500); red = o.red; if (p && driver) { const a = (p.az * Math.PI) / 180; Object.assign(driver, { x: p.x, z: p.z, ux: Math.sin(a), uz: -Math.cos(a) }); } return p && { ...p, y: Math.max(0, p.y) + eye }; });
      if (this.cars) this.cars.driver = driver; this.draw(); this.say(matchMedia('(pointer: coarse)').matches ? 'Drag to look around.' : 'Drag to look around. The arrow keys pick the next turn, Esc stops.', 5000);
    }; set(50);
  }
}
