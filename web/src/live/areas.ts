import * as THREE from 'three';
import { U } from '../engine/env.ts';
import { isPhone } from '../engine/device.ts';

/**
 * A map of kinds laid over the ground, such as zoning: every spot has one class, and each class a colour (city.json "areas"). One is shown
 * at a time. `file`.json says where the grid lies and names the classes; `file`.bin holds the grid from the northwest corner, row by row, as
 * runs of three bytes: the class (0 for none), then how many cells, low byte first. Both are fetched when the layer is first switched on.
 * A map a source on the server makes (`file` "/api/maps/<id>", see AdapterContext.setMap) comes as the one .json, with the grid in it as `runs`, in base64.
 */
export interface AreaMeta { asOf: string; x0: number; z0: number; cell: number; w: number; h: number; classes: [string, string][]; /** more for the card */ rows?: [string, string][] }
/** Unpacks the runs. With `skip` 2 every other cell of every other row is kept, for a phone. */
export function unrun(src: Uint8Array, w: number, h: number, skip = 1): Uint8Array {
  const W = Math.ceil(w / skip), out = new Uint8Array(W * Math.ceil(h / skip)); let i = 0;
  for (let p = 0; p + 2 < src.length; p += 3) {
    const v = src[p], end = Math.min(w * h, i + (src[p + 1] | (src[p + 2] << 8)));
    if (skip === 1) { if (v) out.fill(v, i, end); i = end; continue; }
    while (i < end) { const r = Math.floor(i / w), stop = Math.min(end, (r + 1) * w); if (v && r % skip === 0) { const c = i - r * w; out.fill(v, (r / skip) * W + Math.ceil(c / skip), (r / skip) * W + Math.ceil((stop - r * w) / skip)); } i = stop; }
  }
  return out;
}
type Get = (url: string) => Promise<{ meta: AreaMeta; runs: Uint8Array }>;
const fetched: Get = async (file) => { if (file.startsWith('/api/')) { const r = await fetch(`${file}.json`, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); const { runs, ...meta } = await r.json(); return { meta, runs: Uint8Array.from(atob(runs), (c) => c.charCodeAt(0)) }; } const [a, b] = await Promise.all([`${file}.json`, `${file}.bin`].map((u) => fetch(u, { priority: 'low' }))); if (!a.ok || !b.ok) throw new Error(`${a.status} ${b.status}`); return { meta: await a.json(), runs: new Uint8Array(await b.arrayBuffer()) }; };
export class Areas {
  meta: AreaMeta | null = null; private cells: Uint8Array | null = null; private w = 0; private cell = 1; private tex: THREE.DataTexture | null = null; private wait: Promise<void> | null = null;
  constructor(readonly id: string, private file: string, private get: Get = fetched, private skip = isPhone() ? 2 : 1) {}
  load(): Promise<void> {
    return (this.wait ??= this.get(this.file).then(({ meta, runs }) => { this.meta = meta; this.cells = unrun(runs, meta.w, meta.h, this.skip); this.w = Math.ceil(meta.w / this.skip); this.cell = meta.cell * this.skip; }, () => { setTimeout(() => (this.wait = null), 30000); }));
  }
  /** The class at a spot: its name and colour. */
  at(x: number, z: number): [string, string] | null {
    if (!this.meta || !this.cells) return null; const c = Math.floor((x - this.meta.x0) / this.cell), r = Math.floor((z - this.meta.z0) / this.cell); if (c < 0 || r < 0 || c >= this.w || (r + 1) * this.w > this.cells.length) return null;
    return this.meta.classes[this.cells[r * this.w + c] - 1] ?? null;
  }
  /** Hands this map to the ground's shader. */
  show() {
    const m = this.meta; if (!m || !this.cells) return; const h = this.cells.length / this.w;
    if (!this.tex) { const t = (this.tex = new THREE.DataTexture(this.cells, this.w, h, THREE.RedFormat)); t.minFilter = t.magFilter = THREE.NearestFilter; t.unpackAlignment = 1; t.generateMipmaps = false; t.needsUpdate = true; }
    U.uAreaMap.value = this.tex; U.uAreaBox.value.set(m.x0, m.z0, this.cell, 0); m.classes.forEach(([, c], i) => new THREE.Color(c).toArray(U.uAreaPal.value, (i + 1) * 3));
  }
  hide() { this.tex?.dispose(); this.tex = null; }
}
