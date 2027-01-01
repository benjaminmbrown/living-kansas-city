import { say, sayAll } from './say.ts';
import { loosely, near, vanished, type Listing } from './listings.ts';
import { Clearings, Places } from './sorted.ts';
import type { Lanes } from './roads.ts';
import { heightFile, shoreFile, tileList, tilesVersion } from '../../../shared/tilefiles.ts';
import { ready, unpackRough } from '../../../shared/heights.ts';
import * as THREE from 'three';
import { U } from './env.ts';
import { groundMaterial, lawn, plainGround } from './ground.ts';
import { buildingMaterial, depthMaterial } from './buildings.ts';
import { hasSea, waterMaterial, shore } from './water.ts';
import { decodeHeight, type Sections } from './codec.ts';
import { INNER, done, swap, type Swap } from './part.ts';
import { leanPicture, once } from './lean.ts';
import { castR, TREE_GROW, treeKeep, boughDepth, boughMaterial, foliageGeometry, foliageMaterial, lampMaterial, treeDepth, treeGeometry, treeMaterial, treeUniforms } from './trees.ts';
import { lampKind, LAMPS } from './lamps.ts';
import { lampsOf, shadeMesh } from './lightmap.ts';
import { type ShadeJob, type shades, shadesOf } from './shades.ts';
import { untreed } from './stalls.ts';
import { poleMesh } from './poles.ts';
import { plainer, doorMesh, shrubMesh } from './shrubs.ts';
import { porches, type PorchJob } from './porches.ts';
import { CELLS, freeDrives, nextDoor, pavingBy, type Drive, type Home, type Lots, type Yards } from './yards.ts';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { glowMesh, lampGlow } from './glow.ts';
import { bulbs } from './decor.ts';
import type { Circle } from './clearing.ts';
type Hall = [number[], number];
import { Standing } from './plants.ts';
import { cropMaterial, cropMesh, LAYERS_OF_PLANTS } from './crops.ts';
import { fieldIn, type Fields } from './crops-cut.ts';
/** How far around the view distant ground is fetched ahead (m). */ const AROUND = 14000;
/** How far away lamps still go into the light map (m), and the size of a step in a tree's place. */ const POOLS = 6500, POLES = 1400, SHRUBS = 800, TREE_UNIT = 0.0625;
/** Frames between building one tile's shade and the next, so that none is felt. */ const SHADE_EVERY = 2;
/** The tiles with real lots; nothing until their list has come, and yards wait for it. */
let platted: Set<string> | undefined = CITY.lots ? undefined : new Set();
if (CITY.lots && typeof document !== 'undefined') fetch(`${CITY.lots}/index.json`).then((r) => (r.ok ? r.json() : { tiles: [] })).catch(() => ({ tiles: [] })).then((d: { tiles: string[] }) => { platted = new Set(d.tiles); });
const glowOn = () => U.uLamps.value > 0.02 && U.uGlow.value > 0;

export interface CityMeta {
  lat0: number; lon0: number; tile: number; cell: number; gx0: number; gn0: number; gw: number; gh: number; built: string; v?: string; /** the street lamps have kinds (lamps.ts) */ lamps?: boolean;
  tiles: Record<'g' | 'f' | 'b' | 'm' | 'l' | 't', [number, number][]>; hoods: { n: string; x: number; y: number; a: number; r: [number, number][] }[]; styles: string[];
}
type Decoded = { head: any; s: Sections; bytes: number };
interface Tile { key: string; kind: string; tx: number; ty: number; cx: number; cz: number; state: 0 | 1 | 2 | 3; objs: THREE.Object3D[]; used: number; info?: Int16Array; names?: string[]; bytes: number; wantT: number; fails: number; lanes?: Lanes[]; /** footpaths */ paths?: Lanes[]; feet?: Float32Array; /** more is known of it than it shows: it is fetched again, and stays as it is until that has come */ old?: boolean; /** and has been asked for */ asked?: boolean }

/** normalized int16 -> metres */
const SC = 32767 / 16, /** the kind of lamp a car park has */ LOT_LIGHT = LAMPS.findIndex((l) => l.id === 'area'), /** a ball round a tile's lamps, metres */ LAMPS_IN = 740;
function geom(p: Int16Array, a: Uint8Array, i: Uint16Array | Uint32Array, r: number): THREE.BufferGeometry {
  // normalized formats only: SSCALED/USCALED have no native D3D/Metal equivalent and get converted on the CPU
  const g = new THREE.BufferGeometry();
  g.setAttribute('pos4', once(new THREE.BufferAttribute(p, 4, true)));
  g.setAttribute('attr', once(new THREE.BufferAttribute(a, 4, true))); g.setIndex(once(new THREE.BufferAttribute(i, 1)));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 40 / SC, 0), r / SC);
  return g;
}

/** Is a square of distant buildings so far off that a 60 m one stands under two pixels tall? `spread` is the view's height at one metre. */
export const tooSmall = (dist: number, spread: number, screen: number) => (60 / (dist * spread)) * screen < 2;

/** Streams and level-of-details the baked city. */
/** How far trees are drawn leaf by leaf, and how many at most, on the best tier. */
const NEAR_TREE = 600, NEAR_MOST = 2000;
/** The same for a phone or a slow computer, before its quality is taken off. */
const SLOW_TREE = 420, SLOW_MOST = 1000;
/** How far they still have their boughs and clumps of leaves, and how far those cast the shadow. */
const MID_TREE = 2200, SHADE_TREE = 800;
/** The visitor's choice of detail distance (City.reach, 1 to 3, or 4 in ultra) as it works on trees: they grow small on the screen long before they grow few. */
export const treeReach = (reach: number) => ({ near: 1 + (reach - 1) * 0.9, most: 1 + (reach - 1) * 2.5, mid: 1 + (reach - 1) * 0.4 });
/** The trees nearest the eye, gathered out of the tiles each time the view changes and drawn in full. The tiles' own copies fade out in the
 * same ring (uNearR). When more stand within reach than the tier allows, the ring closes in. */
const MOST = treeReach(4).most, NONE = new Float32Array(16), /** metres: how far off driveways are laid out, and where they, and the small streets, have faded */ DRIVES = 2300, YARD = { x: 1e9, y: 1e9 }, ALL = [0, 1];
export class CloseTrees {
  mesh: THREE.Mesh; private g = new THREE.InstancedBufferGeometry(); private inst = new Int16Array(NEAR_MOST * MOST * 4); private crown = new Uint8Array(NEAR_MOST * MOST); private org = new Float32Array(NEAR_MOST * MOST * 3); private key = '';
  constructor() {
    const f = foliageGeometry(); for (const k of ['position', 'off', 'leaf']) this.g.setAttribute(k, f.getAttribute(k));
    this.g.setAttribute('inst', new THREE.InstancedBufferAttribute(this.inst, 4, true)); this.g.setAttribute('crown', new THREE.InstancedBufferAttribute(this.crown, 1, true)); this.g.setAttribute('org', new THREE.InstancedBufferAttribute(this.org, 3)); this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, foliageMaterial); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.visible = false; this.mesh.userData.n = 1;
  }
  pick(cam: THREE.PerspectiveCamera, frustum: THREE.Frustum, wood: THREE.Mesh[], quality: number, built: number, reach = 1) {
    const e = cam.position, m = cam.matrixWorld.elements, key = `${e.x.toFixed(1)},${e.y.toFixed(1)},${e.z.toFixed(1)},${m[8].toFixed(3)},${m[9].toFixed(3)},${m[10].toFixed(3)},${wood.length},${built},${quality},${reach}`; if (key === this.key) return; this.key = key;
    const more = treeReach(reach), slow = quality < 0.7, most = Math.round((slow ? SLOW_MOST : NEAR_MOST) * Math.min(MOST, more.most) * Math.min(1, quality)), far = (slow ? SLOW_TREE : NEAR_TREE) * more.near * Math.min(1, quality), sph = new THREE.Sphere(new THREE.Vector3(), 14), found: number[] = [], where: number[] = [], dist: number[] = [];
    for (let w = 0; w < wood.length; w++) {
      const o = wood[w], g = o.geometry as THREE.InstancedBufferGeometry, a = g.getAttribute('inst').array as Int16Array, n = Math.min(g.instanceCount, a.length / 4), px = o.position.x, pz = o.position.z;
      for (let i = 0, k = 0; i < n; i++, k += 4) {
        const x = a[k] / 16 + px, y = a[k + 1] / 16, z = a[k + 2] / 16 + pz, dx = x - e.x, dz = z - e.z, dy = y - e.y, d = dx * dx + dy * dy + dz * dz; if (d > far * far) continue;
        sph.center.set(x, y + 8, z); if (frustum.intersectsSphere(sph)) { found.push(i); where.push(w); dist.push(d); }
      }
    }
    // too many: the ring closes in to where the count fits, found by counting them in narrow rings, as sorting thousands at every step of the camera would show
    let ring = far; if (found.length > most) { const bins = new Uint32Array(1024), k = 1024 / far; for (const d of dist) bins[Math.min(1023, Math.floor(Math.sqrt(d) * k))]++; let n = 0, b = 0; while (b < 1024 && n + bins[b] <= most) n += bins[b++]; ring = b / k; }
    const r2 = ring * ring; let count = 0;
    for (let f = 0; f < found.length && count < most; f++) {
      if (dist[f] > r2) continue; const j = count++, o = wood[where[f]], i = found[f], g = o.geometry, a = g.getAttribute('inst').array as Int16Array; for (let c = 0; c < 4; c++) this.inst[j * 4 + c] = a[i * 4 + c];
      this.crown[j] = (g.getAttribute('crown')?.array as Uint8Array | undefined)?.[i] ?? 0; this.org[j * 3] = o.position.x; this.org[j * 3 + 1] = 0; this.org[j * 3 + 2] = o.position.z;
    }
    for (const k of ['inst', 'crown', 'org']) { const a = this.g.getAttribute(k) as THREE.InstancedBufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true; }
    this.g.instanceCount = count; this.mesh.visible = count > 0; treeUniforms.uNearR.value = count ? ring : 0; treeUniforms.uEye.value.copy(e);
  }
}
/** the half float of every number of sixteenths: a grid has millions of points but only so many different heights */
const halves = () => { const half = new Uint16Array(65536); for (let i = -32768; i < 32768; i++) half[i & 65535] = THREE.DataUtils.toHalfFloat(i / 16); return half; };
export class City {
  group = new THREE.Group();
  heightData!: Float32Array; meta!: CityMeta; version = '';
  private have: Record<string, Set<string>> = {};
  private tiles = new Map<string, Tile>();
  private queue: Tile[] = []; private inflight = 0; private ready: (() => void)[] = [];
  private mats = { base: groundMaterial('base'), overlay: groundMaterial('overlay'), crops: cropMaterial(), structure: groundMaterial('structure'), far: groundMaterial('far'), farov: groundMaterial('faroverlay'), bld: buildingMaterial(false), bldFar: buildingMaterial(true), water: waterMaterial('inland'), waterFar: waterMaterial('far'), sea: waterMaterial('sea') }; /** for building the shaders early: `tiles` are drawn on shapes with pos4 only, `sheet` on a plain plane */ materials() { const { sea, ...tiles } = this.mats; return { tiles: Object.values(tiles) as THREE.Material[], sheet: [sea] as THREE.Material[] }; }
  /** the materials of the ground, which have a plain form to open on */ private floorMats() { const { base, overlay, structure, far, farov } = this.mats; return [base, overlay, structure, far, farov]; }
  plain(on: boolean) { for (const m of this.floorMats()) plainGround(m, on); }
  /** Stand-ins with the whole shader, to have it built while the plain one is drawn. */
  wholeFloors() { return this.floorMats().map((m) => { const c = m.clone(); plainGround(c, false); return c; }); }
  private treeGeo = [treeGeometry(1), treeGeometry(0)]; private close = new CloseTrees(); private boughs = foliageGeometry(true);
  /** holiday lights: what share of the houses have them, and the places (x, z, metres) where every building does; null for none. Set before tiles are built. */ decor: { share: number; trees?: number; all: [number, number, number][] } | null = null; showDecor = true;
  quality = 1; /** off, only the trees go: the street lamps in the same tiles stay lit */ showTrees = true; frame = 0; /** counts tiles built, so dependants know the city changed */ built = 0; sea!: THREE.Mesh; loadedOnce = false; /** the first view has everything big enough to see, though specks on the horizon may still be on their way */ whole = false; pending = 0;
  casters: THREE.Object3D[] = []; /** street lamps, for the water to reflect */ lights: THREE.Object3D[] = [];
  /** bytes of decoded tiles kept on the GPU */
  budget = 260e6; /** most background workers */ hands = 3;

  private opened?: number; private workers: Worker[] = []; private jobs = new Map<number, { ok: (d: Decoded) => void; no: (e: unknown) => void }>(); private jid = 0;
  private decode(url: string, decor?: { share: number; trees?: { url: string; share: number }; all: number[][] }, clear?: Circle[], decks?: number[][], halls?: Hall[], flush?: number[][], known?: Listing, middle?: [number, number], feet?: { url: string; tx: number; ty: number }): Promise<Decoded> {
    if (!this.workers.length) for (let i = 0; i < Math.min(this.hands, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)); i++) { const w = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const j = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); if (e.data.error) j?.no(e.data.error); else j?.ok(e.data); }; this.workers.push(w); }
    return new Promise((ok, no) => { const id = ++this.jid; this.jobs.set(id, { ok, no }); this.workers[id % this.workers.length].postMessage({ id, url: new URL(url, location.href).href, decor, clear, decks, halls, flush, known, middle, feet, pavers: CITY.roundabouts === 'pavers', stalls: CITY.stalls, tracks: CITY.tracks }); });
  }
  /** Another job for one of the workers that fetch the tiles. */
  private work<T>(job: object): Promise<T> { return new Promise((ok, no) => { const id = ++this.jid; this.jobs.set(id, { ok: ok as (d: any) => void, no }); this.workers[id % this.workers.length].postMessage({ id, ...job }); }); }
  /** Called when the heights have downloaded, before they are unpacked: a chance to look at the first view and ask for its tiles. */ ahead?: () => void;
  async init(onProgress: (s: string) => void) {
    this.meta = await tileList<CityMeta>(document.querySelector('link[rel=preload][href^="/city/meta.json"]')?.getAttribute('href'), (u, i) => fetch(u, i)); this.version = tilesVersion(this.meta)!; U.uLampKinds.value = this.meta.lamps ? 1 : 0;
    for (const [k, v] of Object.entries(this.meta.tiles)) this.have[k] = new Set(v.map(([x, y]) => `${x}_${y}`));
    onProgress('terrain');
    const m = this.meta, small = this.straight ? undefined : document.querySelector('link[rel=preload][href^="/city/rough.bin"]')?.getAttribute('href');
    // Nothing can be drawn without the ground. The page opens on a rough one where the server has it, a fifteenth of the size, and takes the full one after the first view.
    const first = small ? await fetch(small).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return unpackRough(await r.arrayBuffer(), m.gw, m.gh); }).catch(() => null) : null;
    if (first) { this.rough = true; this.ahead?.(); const g = ready(first.at, first.w, first.h, halves()); this.ground0(g.data, g.tex, first.w, first.h, m.cell * first.every); }
    else {
      const packed = await (await fetch(heightFile(this.version))).arrayBuffer();
      // They get the connection to themselves: over HTTP/2 two dozen tiles beside them would take most of it. Unpacking them, and all else before the first frame,
      // takes a phone a second or more, and the tiles download meanwhile.
      this.ahead?.(); await new Promise((r) => setTimeout(r)); // let the requests out before the page is busy
      const g = ready(decodeHeight(packed, m.gw, m.gh), m.gw, m.gh, halves()); this.heightData = g.data; this.ground0(g.data, g.tex, m.gw, m.gh, m.cell); this.filled();
    }
    try {
      const b = await (await fetch(shoreFile(this.version))).arrayBuffer(), dv = new Float32Array(b, 0, 6), [x, z, w, hh, nw, nh] = dv; this.shoreData = new Uint8Array(b, 24); this.tidal = hasSea(this.shoreData); this.shoreBox = [x, z, w, hh, nw, nh];
      const st = new THREE.DataTexture(new Uint8Array(b, 24), nw, nh, THREE.RedFormat); st.minFilter = st.magFilter = THREE.LinearFilter; st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping; st.needsUpdate = true;
      shore.uShore.value = st; shore.uShoreBox.value.set(x, z, w, hh);
    } catch { /* sea still renders, without depth tint */ }
    const sg = new THREE.PlaneGeometry(260000, 260000, 1, 1); sg.rotateX(-Math.PI / 2); { const a = sg.getAttribute('position'), q = new Float32Array(a.count * 4); for (let i = 0; i < a.count; i++) q.set([a.getX(i), a.getY(i), a.getZ(i), 0], i * 4); sg.setAttribute('pos4', new THREE.BufferAttribute(q, 4)); }
    this.sea = new THREE.Mesh(sg, this.mats.sea); this.sea.frustumCulled = false; this.sea.renderOrder = 9; /* after the land, so hidden water costs nothing */ this.sea.visible = this.tidal; /* inland, the sea level lies far under the ground and would show as an ocean past the edge of the map */ this.group.add(this.sea);
  }
  /** Opened on rough heights, with the full ones still to come: `heightData` is empty until then, and what is set on the ground once waits for them. */ rough = false;
  /** Opening right above a street: houses are the whole view and need the full heights, so they come first and the rough ones are not asked for. */ straight = false;
  private filled!: () => void; /** the full heights are in */ full = new Promise<void>((ok) => (this.filled = ok)); private asked = 0;
  private land: { at: Float32Array; w: number; h: number; cell: number } | null = null;
  private ground0(at: Float32Array, tex: Uint16Array, w: number, h: number, cell: number) {
    const m = this.meta, t = new THREE.DataTexture(tex, w, h, THREE.RedFormat, THREE.HalfFloatType), z0 = -(m.gn0 + (h - 1) * cell); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.land = { at, w, h, cell }; (U.uHeight.value as THREE.Texture | null)?.dispose(); U.uHeight.value = leanPicture(t); U.uHeightBox.value.set(m.gx0 - cell / 2, z0 - cell / 2, w * cell, h * cell);
  }
  /** The full heights, unpacked beside the page so that it never stands still. */
  private fill() {
    if (this.asked) return; this.asked = performance.now(); const m = this.meta, half = halves();
    this.work<{ data: Float32Array; tex: Uint16Array }>({ land: { url: new URL(heightFile(this.version), location.href).href, w: m.gw, h: m.gh, half } }).then((g) => { this.heightData = g.data; this.ground0(g.data, g.tex, m.gw, m.gh, m.cell); this.rough = false; for (const t of this.tiles.values()) if ('wet' in t) (t as any).wet = this.atSea(t); this.filled(); }, () => { setTimeout(() => (this.asked = 0), 5000); });
  }
  private atSea(t: Tile) { return Math.abs(this.height(t.cx, t.cz) - 2) < 6; }
  height(x: number, z: number): number {
    const l = this.land; if (!l) return 5; const m = this.meta, fx = Math.min(Math.max((x - m.gx0) / l.cell, 0), l.w - 1.001), fn = Math.min(Math.max((-z - m.gn0) / l.cell, 0), l.h - 1.001), i = fx | 0, j = fn | 0, a = fx - i, b = fn - j, H = l.at, o = j * l.w + i;
    return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + l.w] * (1 - a) + H[o + l.w + 1] * a) * b;
  }
  waterInView = true; private shoreData: Uint8Array | null = null; /** false for an inland city: past its edges lies more land, not sea */ private tidal = true; private shoreBox = [0, 0, 1, 1, 1, 1]; private ray = new THREE.Raycaster();
  /** Is open sea on screen? Tested at a few points against the shore raster. */
  private seaInView(cam: THREE.PerspectiveCamera) {
    const d = this.shoreData; if (!d) return true; if (!this.tidal) return false; const [x0, z0, w, h, nw, nh] = this.shoreBox, v = new THREE.Vector2(), p = new THREE.Vector3();
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { this.ray.setFromCamera(v.set((i + 0.5) / 3 - 1, (j + 0.5) / 2 - 1), cam); const r = this.ray.ray; if (r.direction.y > -0.02) continue; p.copy(r.origin).addScaledVector(r.direction, -r.origin.y / r.direction.y); const u = Math.floor(((p.x - x0) / w) * nw), q = Math.floor(((p.z - z0) / h) * nh); if (u < 0 || q < 0 || u >= nw || q >= nh || d[q * nw + u] > 0) return true; }
    return false;
  }
  /** Scene objects for a loaded tile, hidden until chosen. */
  /** The loaded ground tiles with roads within `r` metres of a place. */
  /** The field, meadow or pasture at a place, where the ground is loaded in full. */
  fieldAt(x: number, z: number) { const t = this.tiles.get(`g${Math.floor(x / 1000)}_${Math.floor(-z / 1000)}`), f = (t as any)?.fields as Fields | undefined; return t?.state === 2 && f ? fieldIn(f, (x - t.cx) * 16, (z - t.cz) * 16) : null; }
  *lanes(x: number, z: number, r: number): Generator<{ cx: number; cz: number; lanes: Lanes[]; paths?: Lanes[]; feet?: Float32Array }> { for (const t of this.tiles.values()) if (t.kind === 'g' && t.state === 2 && t.lanes && (t.lanes.length || t.paths?.length) && Math.abs(t.cx - x) < r + 700 && Math.abs(t.cz - z) < r + 700) yield { cx: t.cx, cz: t.cz, lanes: t.lanes, paths: t.paths, feet: t.feet }; }
  /** The stalls of car parks in the loaded tiles around a place, as middles() in stalls.ts gives them, and the ways out to a street, as waysOut() in drives.ts does. */
  *stalls(x: number, z: number, r: number): Generator<{ cx: number; cz: number; at: Float32Array; out?: Float32Array }> { for (const t of this.tiles.values()) { const at = (t as any).stalls as Float32Array | undefined; if (at && t.kind === 'g' && t.state === 2 && Math.abs(t.cx - x) < r + 500 && Math.abs(t.cz - z) < r + 500) yield { cx: t.cx, cz: t.cz, at, out: (t as any).out }; } }
  /** The driveways of houses in the loaded tiles around a place, from the middle of each tile; none while yards are not drawn. */
  *driveways(x: number, z: number, r: number): Generator<{ cx: number; cz: number; drives: Drive[] }> { if (lawn.value) for (const t of this.tiles.values()) { const drives = (t as any).drives as Drive[] | undefined; if (drives?.length && t.state === 2 && Math.abs(t.cx - x) < r + 500 && Math.abs(t.cz - z) < r + 500) yield { cx: t.cx, cz: t.cz, drives }; } }
  /** 0 to 1: how far a square that has just arrived has faded in. */
  private floors = new Map<string, Swap<Tile>>(); private houses = new Map<string, Swap<Tile>>();
  /** Tells the shaders, before an object is drawn, what share of its square it has: see part.ts. */
  private parted(o: THREE.Mesh, t: Tile) { const own = o.onBeforeRender; o.onBeforeRender = (r, s, c, g, mat: any, k) => { own.call(o, r, s, c, g, mat, k); const u = mat.uniforms?.uPart; if (!u) return; const [a, b] = o.userData.yard ? [0, done(o.userData.yard, performance.now())] : ((t as any).part ?? ALL) as [number, number], band = o.userData.yard ? YARD.x : YARD.y; if (mat === this.mats.overlay && mat.uniforms.uBand.value !== band) { mat.uniforms.uBand.value = band; mat.uniformsNeedUpdate = true; } if (u.value.x !== a || u.value.y !== b) { u.value.set(a, b); mat.uniformsNeedUpdate = true; } }; }
  private come(t: Tile) { return t.state === 2 ? Math.min(1, (performance.now() - ((t as any).born ?? 0)) / 900) : 0; }
  private build(t: Tile, d: Decoded) {
    (t as any).born = this.loadedOnce ? performance.now() : 0;
    const { head, s } = d; t.bytes = d.bytes;
    const add = (o: THREE.Mesh, order: number, cast = false) => {
      o.position.set(t.cx, 0, t.cz); o.scale.setScalar(SC); o.renderOrder = order; o.matrixAutoUpdate = false; o.updateMatrix(); o.visible = false; if (cast) { o.userData.cast = true; o.userData.depth = depthMaterial; }
      if (t.kind !== 'f' && t.kind !== 'l') this.parted(o, t);
      this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true);
    };
    const masked = (o: THREE.Mesh, which: 'gcell' | 'bcell') => { o.onBeforeRender = (_r, _s, _c, _g, mat: any) => { if (mat.uniforms?.uCell) sayAll(mat, 'uCell', (t as any)[which] ?? NONE); }; };
    const R = t.kind === 'f' || t.kind === 'l' ? 2900 : 740;
    if (t.kind === 'g') {
      t.feet = s.feet as unknown as Float32Array | undefined; (t as any).streets = s.streets; (t as any).under = s.under; (t as any).stalls = s.stalls; (t as any).out = s.ways_out; (t as any).masts = s.masts; t.lanes = [...(s.lane ? [{ at: s.lane, ways: s.ways }] : []), ...(s.span ? [{ at: s.span, ways: s.spans }] : [])] as unknown as Lanes[]; t.paths = [...(s.trod ? [{ at: s.trod, ways: s.trods }] : []), ...(s.over ? [{ at: s.over, ways: s.overs }] : [])] as unknown as Lanes[];
      const yards = (o: THREE.Mesh) => { o.onBeforeRender = (_r, _s, _c, _g, mat: any) => { const u = mat.uniforms, l = (this.tiles.get(`b${t.tx}_${t.ty}`) as any)?.lots; if (!u?.uHasLots) return; { const w = this.tiles.get(`t${t.tx}_${t.ty}`); say(mat, 'uTreesIn', w ? this.come(w) : this.have.t?.has(`${t.tx}_${t.ty}`) ? 0 : 1); } say(mat, 'uHasLots', l ? 1 : 0); if (l) { say(mat, 'uLots', l[0]); say(mat, 'uHomes', l[1]); } }; return o; };
      if (s.bp) add(yards(new THREE.Mesh(geom(s.bp, s.ba, s.bi, R), this.mats.base)), 0);
      if (s.wp) { add(new THREE.Mesh(geom(s.wp, s.wa, s.wi, R), this.mats.water), 4); (t as any).wet = this.atSea(t); }
      if (s.op) { const g = geom(s.op, s.oa, s.oi, R); if (s.road) g.setAttribute('road', once(new THREE.BufferAttribute(s.road, 1, true))); add(yards(new THREE.Mesh(g, this.mats.overlay)), 1); }
      if (s.jp) add(new THREE.Mesh(geom(s.jp, s.ja, s.ji, R), this.mats.overlay), 1.5); if (s.jq) { let k = 0; const o = shrubMesh(s.jq as Float32Array, () => (s.jh as Float32Array)[k++] ?? s.jh[0]); if (o) { add(o, 8); o.scale.setScalar(1); o.updateMatrix(); o.updateMatrixWorld(true); } } { const own = this.listed(t)?.plants, o = own?.length ? shrubMesh(new Float32Array(own), (x, z) => this.height(x + t.cx, z + t.cz)) : null; if (o) { add(o, 8); o.scale.setScalar(1); o.updateMatrix(); o.updateMatrixWorld(true); } } // where streets meet, over the roads of the tiles beside too
      if (s.fp) { const f = { p: s.fp, a: s.fa, i: s.fi, over: s.fo } as unknown as Fields; (t as any).fields = f; add(cropMesh(f, this.mats.crops, R / SC), 5); }
      if (s.sp) add(new THREE.Mesh(geom(s.sp, s.sa, s.si, R + 500), this.mats.structure), 6, true);
    } else if (t.kind === 'f') {
      if (s.bp) { const o = new THREE.Mesh(geom(s.bp, s.ba, s.bi, R), this.mats.far); masked(o, 'gcell'); add(o, 0); }
      if (s.wp) { const o = new THREE.Mesh(geom(s.wp, s.wa, s.wi, R), this.mats.waterFar); masked(o, 'gcell'); add(o, 4); }
      if (s.op) { const o = new THREE.Mesh(geom(s.op, s.oa, s.oi, R), this.mats.farov); masked(o, 'gcell'); add(o, 1); }
    } else if (t.kind === 'b' || t.kind === 'm') {
      const o = new THREE.Mesh(geom(s.p, s.a, s.i, R + 200), this.mats.bld); add(o, 7, true); if (t.kind === 'b') {
        if (s.bulbs) { const b = bulbs({ at: s.bulbs, upto: head.upto }, new THREE.Vector3(t.cx, 0, t.cz), R + 200); if (b) { this.group.add(b); t.objs.push(b); b.updateMatrixWorld(true); } }
        if (s.wound) { const b = bulbs({ at: s.wound, upto: head.wound }, new THREE.Vector3(t.cx, 0, t.cz), R + 200); if (b) { b.userData.tree = true; this.group.add(b); t.objs.push(b); b.updateMatrixWorld(true); } }
        t.info = s.info.slice(); t.names = head.names; (t as any).walls = s.walls; if (s.pools) { const n = s.pools.length / 4, m = glowMesh(s.pools as Float32Array, new Float32Array(n).fill(1 + LAMPS.findIndex((l) => l.id === 'area')), new THREE.Vector3(t.cx, 0, t.cz), 940); if (m) { this.group.add(m); m.updateMatrixWorld(true); t.objs.push(m); } } } (t as any).bmesh = o; (t as any).dated = false; if (this.yearOn) void this.dated(t);
    } else if (t.kind === 'l') { const o = new THREE.Mesh(geom(s.p, s.a, s.i, R), this.mats.bldFar); masked(o, 'bcell'); add(o, 7, true); (t as any).bmesh = o; (t as any).dated = false; if (this.yearOn) void this.dated(t); }
    else if (t.kind === 't') {
      if (s.t) {
        const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', this.treeGeo[0].getAttribute('position')); g.setAttribute('inst', new THREE.InstancedBufferAttribute(s.t, 4, true)); /* kept on this side too: CloseTrees picks from it */ if (s.c) g.setAttribute('crown', new THREE.InstancedBufferAttribute(s.c, 1, true)); { const n = s.t.length / 4, rank = new Uint8Array(n); for (let i = 0; i < n; i++) rank[i] = (i * 255) / n; g.setAttribute('rank', new THREE.InstancedBufferAttribute(rank, 1, true)); } /* they are stored in no order, so the first of them are a fair sample */ g.instanceCount = s.t.length / 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), R);
        const o = new THREE.Mesh(g, treeMaterial); this.fadesIn(o, t); o.position.set(t.cx, 0, t.cz); o.renderOrder = 8; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.userData.cast = true; o.userData.depth = treeDepth; o.userData.n = s.t.length / 4; this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true);
      }
      if (s.l) this.lampsTo(t, s.l);
    }
  }
  private get(kind: string, tx: number, ty: number, k = `${tx}_${ty}`): Tile | null {
    if (!this.have[kind]?.has(k)) return null;
    const key = kind + k; let t = this.tiles.get(key);
    if (!t) { const S = kind === 'f' || kind === 'l' ? 4000 : 1000; t = { key, kind, tx, ty, cx: tx * S + S / 2, cz: -(ty * S + S / 2), state: 0, objs: [], used: 0, bytes: 0, wantT: 0, fails: 0 }; this.tiles.set(key, t); }
    return t;
  }
  /** The wide tiles of a kind, all of which are looked at in every frame, with their places read from their names once. */
  private broad(kind: 'f' | 'l') { const of = this.have[kind], b = this.wides[kind]; if (b && b.of === of && b.n === of?.size) return b.l; const l = [...(of ?? [])].map((k) => { const [tx, ty] = k.split('_').map(Number); return { k, tx, ty, cx: tx * 4000 + 2000, cz: -(ty * 4000 + 2000) }; }); this.wides[kind] = { of, n: of?.size, l }; return l; }
  private wides: Partial<Record<'f' | 'l', { of?: Set<string>; n?: number; l: { k: string; tx: number; ty: number; cx: number; cz: number }[] }>> = {};
  private want(t: Tile | null, pri: number) { if (!t) return; if (this.rough && (t.kind === 'b' || t.kind === 't')) { /* these set lamps, plants and doors on the ground */ this.fill(); return; } t.used = this.frame; t.wantT = pri; if (t.state === 0) { t.state = 1; this.queue.push(t); } else if (t.state === 2 && t.old && !t.asked) { t.asked = true; this.queue.push(t); } }
  private pump() {
    if (this.queue.length > 1) this.queue.sort((a, b) => a.wantT - b.wantT);
    // The opening view is some hundreds of tiles behind a loading screen, and each costs a round trip: ask for more at once. After
    // that fewer, so that when the view moves the nearest tiles do not stand behind a crowd already on its way.
    const most = this.loadedOnce ? 10 : 24;
    while (this.inflight < most && this.queue.length) {
      const t = this.queue.shift()!;
      if (this.frame - t.used > 90) { this.unasked(t); continue; }
      this.inflight++; const places = this.places.all.length, known = this.clear.length, decks = this.decks.length + this.halls.length;
      this.decode(`/city/${t.kind}/${t.tx}_${t.ty}.bin?v=${this.version}`, t.kind === 'b' && this.decor ? { share: this.decor.share, trees: this.decor.trees && this.have.t?.has(`${t.tx}_${t.ty}`) ? { url: new URL(`/city/t/${t.tx}_${t.ty}.bin?v=${this.version}`, location.href).href, share: this.decor.trees } : undefined, all: this.decor.all.map(([x, z, r]) => [x - t.cx, z - t.cz, r]) } : undefined, this.within(t), this.spans(t), this.under(t), t.kind === 'g' && CITY.sidewalks ? (CITY.sidewalks.flush ?? []).map(([lon, lat, r]) => [toX(lon) - t.cx, toZ(lat) - t.cz, r]) : undefined, this.listed(t), [t.cx, t.cz], t.kind === 'g' && CITY.crossings ? { url: new URL(`${CITY.crossings}/${Math.floor(t.tx / 8)}_${Math.floor(t.ty / 8)}.json`, location.href).href, tx: t.tx, ty: t.ty } : undefined)
        .then((d) => this.ready.push(() => { if ((places < this.places.all.length && this.listed(t)) || (known < this.clear.length && this.within(t, this.clear, known)) || (decks < this.decks.length + this.halls.length && (this.spans(t) || this.under(t)))) { this.unasked(t); return; } const over = t.state === 2; if (over) this.strip(t); this.build(t, d); if (over) (t as any).born = 0; /* it was there: nothing to fade in */ t.old = t.asked = false; t.state = 2; this.built++; }))
        .catch(() => { t.fails++; setTimeout(() => this.unasked(t), Math.min(30000, 1000 * 2 ** t.fails)); })
        .finally(() => { this.inflight--; if (!this.loadedOnce) this.pump(); /* behind the loading screen frames can be far apart: do not wait for one to ask for the next */ });
    }
  }
  standing?: Standing;
  private stand(cam: THREE.PerspectiveCamera, frustum: THREE.Frustum, q: number) {
    this.standing ??= new Standing((tx, ty) => { if (!this.have.g?.has(`${tx}_${ty}`)) return null; const t = this.tiles.get(`g${tx}_${ty}`); return t?.state === 2 ? ((t as any).fields as Fields | undefined) ?? null : undefined; }, (x, z) => this.height(x, z)); if (!this.standing.group.parent) this.group.add(this.standing.group); this.standing.update(cam, frustum, U.uFarmDay.value > 0.5, q);
  }
  private clear = new Clearings(); private decks: number[][] = [];
  /** Lines, [x, z, x, z, ..], of bridges in the tiles that something better is drawn for. */
  clearDecks(l: number[][]) { this.decks.push(...l); for (const t of this.tiles.values()) if (t.state === 2 && this.spans(t)) t.old = true; }
  private places = new Places(); private far: { n: number; l: Listing[] } = { n: -1, l: [] };
  /** What is known of single places, see listings.ts. Tiles that are in already are fetched again. */
  /** The place a farm field belongs to, if something is known of it. */
  placeAt(x: number, z: number) { return this.places.all.find((l) => l.fields?.some((f) => { let odd = false; for (let i = 0, j = f.ring.length - 2; i < f.ring.length; j = i, i += 2) if (f.ring[i + 1] > z !== f.ring[j + 1] > z && x < ((f.ring[j] - f.ring[i]) * (z - f.ring[i + 1])) / (f.ring[j + 1] - f.ring[i + 1]) + f.ring[i]) odd = !odd; return odd; })); }
  known(l: Listing[]) { this.places.add(l); const fresh = new Places(); fresh.add(l); for (const t of this.tiles.values()) if (t.state === 2 && this.listed(t, fresh)) t.old = true; /* only what the new ones touch */ }
  private listed(t: Tile, of = this.places): Listing | undefined { if (t.kind === 'l') { if (of === this.places && this.far.n !== of.all.length) this.far = { n: of.all.length, l: vanished(of.all) }; return near(of === this.places ? this.far.l : vanished(of.all), t.cx, t.cz, 2000); } if (t.kind === 'm') return near(loosely(of.at(t.cx, t.cz)), t.cx, t.cz); /* the coarse buildings stand far off, and cast the shadows near by as well */ return 'gbt'.includes(t.kind) ? of.near(t.cx, t.cz) : undefined; }
  private halls: Hall[] = [];
  /** Buildings that are taller than the tiles have them: outlines, [x, z, x, z, ..], and heights in metres. */
  heighten(l: Hall[]) { this.halls.push(...l); for (const t of this.tiles.values()) if (t.state === 2 && this.under(t)) t.old = true; }
  private under(t: Tile): Hall[] | undefined { if (!'bml'.includes(t.kind)) return undefined; const h = t.kind === 'l' ? 2600 : 1000, l = this.halls.filter(([q]) => Math.abs(q[0] - t.cx) < h && Math.abs(q[1] - t.cz) < h); return l.length ? l.map(([q, y]): Hall => [q.map((v, i) => v - (i % 2 ? t.cz : t.cx)), y]) : undefined; }
  private spans(t: Tile): number[][] | undefined { if (t.kind !== 'g') return undefined; const l = this.decks.filter((q) => Math.abs(q[0] - t.cx) < 700 && Math.abs(q[1] - t.cz) < 700); return l.length ? l.map((q) => q.map((v, i) => v - (i % 2 ? t.cz : t.cx))) : undefined; }
  /** Circles in which the tiles' own buildings and trees, or only its trees, are left out, as something better is drawn there. Tiles that are in already are fetched again. */
  clearAt(c: Circle[]) { const from = this.clear.length; this.clear.add(c); for (const t of this.tiles.values()) if (t.state === 2 && this.within(t, this.clear, from)) t.old = true; /* only what the new ones touch */ }
  private drop(t: Tile) { const at = `${t.tx}_${t.ty}`; if (this.floors.get(at)?.now === t) this.floors.delete(at); if (this.houses.get(at)?.now === t || this.houses.get(at)?.was === t) this.houses.delete(at); this.strip(t); for (const k of ['fields', 'streets', 'stalls', 'out', 'feet', 'lanes', 'paths']) (t as any)[k] = undefined; /* only read while the square is there */ t.state = 0; t.old = false; }
  /** What was asked for did not come, or came too late: one that shows something goes on showing it. */
  private unasked(t: Tile) { t.asked = false; if (t.state === 1) t.state = 0; }
  private strip(t: Tile) { for (const o of t.objs) { this.group.remove(o); if (o.userData.boughs) for (const k of ['position', 'off', 'leaf']) (o as THREE.Mesh).geometry.deleteAttribute(k); /* every tile's boughs share these */ (o as THREE.Mesh).geometry.dispose(); (o.userData.over as THREE.Texture | undefined)?.dispose(); } (t as any).lots?.forEach((x: THREE.Texture) => x.dispose()); for (const k of ['homes', 'edges', 'beside', 'lots', 'under', 'walls', 'paved', 'lit', 'lampAt', 'shaded', 'masts', 'masted', 'drives', 'freed']) (t as any)[k] = undefined; t.objs = []; t.info = undefined; }
  private within(t: Tile, of = this.clear, from = 0): Circle[] | undefined { if (!'bmlt'.includes(t.kind)) return undefined; const l = of.near(t.cx, t.cz, t.kind === 'l' ? 2000 : 500, from); return l.length ? l.map(([x, z, r, trees]) => [x - t.cx, z - t.cz, r, trees]) : undefined; }
  private show(t: Tile | null, on: boolean) { if (t && t.state === 2) for (const o of t.objs) o.visible = on; }

  /** milliseconds that work done once for a tile has taken in this picture */ private spent = 0;
  /** Such work, as porch lights or the shade of trees, while there is time for it in this picture: one tile too many held a flight up for 30 ms. Where there is none it is asked for again in the next. One always gets through. */
  private once(job: () => void) { if (this.spent > 4) return; const t = performance.now(); job(); this.spent += performance.now() - t; }
  /** Choose levels for this frame. `dist` is camera distance to each tile in metres. */
  update(cam: THREE.PerspectiveCamera, frustum: THREE.Frustum, focus: THREE.Vector3, budgetMs = 5) {
    this.frame++;
    const began = performance.now(), end = began + budgetMs; while (this.ready.length && performance.now() < end) this.ready.shift()!(); this.spent = Math.min(3.5, performance.now() - began);
    const pxScale = Math.tan((cam.fov * Math.PI) / 360) * 2, q = this.quality, far = q * this.reach, sph = new THREE.Sphere();
    const NEAR_G = (3300 * far) / pxScale, FULL = (2100 * far) / pxScale, MID = (6400 * far) / pxScale, TREE = (2700 * far) / pxScale, TREE1 = (1000 * far) / pxScale, more = treeReach(this.reach), MIDT = q >= 0.7 ? MID_TREE * q * more.mid : 0; let water = false;
    for (const t of this.tiles.values()) if (t.state === 2) for (const o of t.objs) o.visible = false;
    const gcell = new Map<string, Float32Array>(), bcell = new Map<string, Float32Array>(), t0 = performance.now(), cell = (m: Map<string, Float32Array>, k: string, i: number, v: number) => { let a = m.get(k); if (!a) m.set(k, (a = new Float32Array(16))); a[i] = v; }, BG = Math.max(500, NEAR_G - 300), BB = Math.max(500, MID - 300);  for (const k of ['bld', 'bldFar'] as const) this.mats[k].uniforms.uBand.value = BB; this.casters.length = 0; this.lights.length = 0; this.pools.length = this.strings.length = 0; const wood: THREE.Mesh[] = [];
    const cp = cam.position; let miss = 0, specks = 0;
    const X0 = this.meta.gx0 / 1000, X1 = X0 + (this.meta.gw - 1) / 32, Y0 = this.meta.gn0 / 1000, Y1 = Y0 + (this.meta.gh - 1) / 32;
    // near tiles in a window around the focus
    const reach = Math.ceil(Math.min(MID, cp.distanceTo(focus) * 2.2) / 1000) + 1, fx = Math.floor(focus.x / 1000), fy = Math.floor(-focus.z / 1000), rr = Math.min(reach, Math.round(20 * this.reach));
    for (let ty = Math.max(Y0, fy - rr); ty <= Math.min(Y1 - 1, fy + rr); ty++) for (let tx = Math.max(X0, fx - rr); tx <= Math.min(X1 - 1, fx + rr); tx++) {
      const cx = tx * 1000 + 500, cz = -(ty * 1000 + 500), ex = cp.x - cx, ez = cp.z - cz, d = Math.max(1, Math.sqrt(ex * ex + cp.y * cp.y + ez * ez) - 500);
      if (d > MID) continue;
      sph.center.set(cx, 60, cz); sph.radius = 800; const vis = frustum.intersectsSphere(sph); sph.radius = 1500; const nearVis = vis || frustum.intersectsSphere(sph);
      if (!nearVis) continue;
      const at = `${tx}_${ty}`, pk = `${Math.floor(tx / 4)}_${Math.floor(ty / 4)}`, bit = (((ty % 4) + 4) % 4) * 4 + (((tx % 4) + 4) % 4), pri = d + (vis ? 0 : 1e5);
      if (d < NEAR_G) { const g = this.get('g', tx, ty, at); if (g) { this.want(g, pri); if (g.state === 2) { if (vis) { this.show(g, true); for (const o of g.objs) if (o.userData.crops) { const n = q < 0.7 ? 6 : LAYERS_OF_PLANTS; o.visible = d < 1500 * far && U.uFarmDay.value > 0.5; (o as any).geometry.instanceCount = n; this.mats.crops.uniforms.uLayers.value = n; } for (const o of g.objs) if (o.userData.shrub) { o.visible = d < SHRUBS * q * this.more; plainer(o as THREE.Mesh, d > 280 || cp.y - this.height(cp.x, cp.z) > 60); } if ((g as any).wet) water = true; } { const s = swap(this.floors, at, g, t0, !this.loadedOnce), k = done(s, t0); (g as any).part = [0, k]; cell(gcell, pk, bit, 1); } } else if (vis) miss++; } }
      const full = d < FULL, b = full ? this.get('b', tx, ty, at) : null, m = this.get('m', tx, ty, at); this.want(b, pri + 50); let shown: Tile | null = null;
      if (b && b.state === 2) shown = b; else { this.want(m, pri + 20); if (m && m.state === 2) shown = m; else if (full === false) { const b2 = this.tiles.get('b' + at); if (b2?.state === 2) shown = b2; } if (vis && (full ? b : m && !shown)) miss++; }
      if (shown) { shown.used = this.frame; { const s = swap(this.houses, at, shown, t0, !this.loadedOnce), k = done(s, t0); (shown as any).part = [0, k]; cell(bcell, pk, bit, s.was && s.was.state === 2 ? 1 : k); if (s.was && k < 1 && s.was.state === 2) { s.was.used = this.frame; (s.was as any).part = [k, 1]; const w = (s.was as any).bmesh as THREE.Mesh; if (w) w.visible = vis; } else s.was = null; } for (const o of shown.objs) { if (o.userData.yard) { o.visible = vis && lawn.value > 0; continue; } if (o.userData.shrub) { o.visible = vis && lawn.value > 0 && d < SHRUBS * q * this.more; plainer(o as THREE.Mesh, d > 280 || cp.y - this.height(cp.x, cp.z) > 60); continue; } if (o.userData.glow) { o.visible = vis && glowOn(); continue; } if (o.userData.upto) { o.visible = vis && this.showDecor && U.uLamps.value > 0.02 && (!o.userData.tree || (this.showTrees && treeUniforms.uKeep.value >= 1)); const s = (d * pxScale) / q; (o as THREE.Points).geometry.setDrawRange(0, o.userData.upto[s < 260 ? 3 : s < 520 ? 2 : s < 1000 ? 1 : 0]); continue; } o.visible = vis; this.casters.push(o); } }
      if (lawn.value && d < DRIVES * q) { const b = this.tiles.get('b' + at), g = this.tiles.get('g' + at); if (b?.state === 2 && g?.state === 2) this.once(() => this.drivesOf(b, g)); if (b?.state === 2 && (b as any).edges) this.once(() => this.edgesOf(b)); }
      if (glowOn() && d < POOLS) for (const kind of ['b', 't']) { const p = this.tiles.get(kind + at); if (p?.state !== 2) continue; this.once(() => (kind === 't' ? this.shadeOf(p) : this.porchesOf(p))); for (const o of p.objs) if (o.userData.upto) { if (this.showDecor && (!o.userData.tree || this.showTrees)) this.strings.push(o as THREE.Points); } else if (o.userData.glow || (o.userData.shade && this.showTrees)) this.pools.push(o as THREE.Mesh); }
      const gt = this.tiles.get('g' + at); if (gt?.state === 2 && d < NEAR_G) for (const o of gt.objs) if (o.userData.cast) this.casters.push(o);
      if (d < TREE) { const t = this.get('t', tx, ty, at); this.want(t, pri + 400); if (t?.state === 2) this.once(() => this.freeOf(t)); if (t?.state === 2 && gt?.state === 2) this.once(() => this.mastsOf(t, gt)); if (t?.state === 2) for (const o of t.objs) { if (o.userData.glow) { o.visible = vis && glowOn(); continue; } if (o.userData.pole) { o.visible = vis && d < POLES * q * this.more; continue; } if (o.userData.boughs || o.userData.shade) continue; if (o.userData.lamp) { o.visible = vis && U.uLamps.value > 0.02; if (U.uLamps.value > 0.02) this.lights.push(o); } else if (!this.showTrees) o.visible = false; else { o.visible = vis; const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry, src = this.treeGeo[d < (g.getAttribute('crown') ? TREE1 * 0.32 : TREE1) ? 0 : 1] /* surveyed woods are dense: the plain shape sooner */.getAttribute('position'); if (g.getAttribute('position') !== src) g.setAttribute('position', src); const k = Math.min(1, treeKeep(Math.max(0, d - 210), TREE) * (1 + TREE_GROW)); g.instanceCount = Math.ceil(o.userData.n * k * (0.4 + 0.6 * Math.min(1, q))); if (d < (TREE / this.reach) * 0.6) this.casters.push(o); if (vis && d < (q < 0.7 ? SLOW_TREE : NEAR_TREE) * q * more.near) wood.push(o as THREE.Mesh);
        if (d < MIDT) { const w = this.boughsOf(t, o as THREE.Mesh); (w.geometry as THREE.InstancedBufferGeometry).instanceCount = g.instanceCount; w.visible = vis; if (d < SHADE_TREE * q * this.more) this.casters.push(w); if (d + 1420 < MIDT * 0.8) o.visible = false; /* every tree here has its boughs */ } } } }
    }
    for (const kind of ['f', 'l'] as const) for (const { k, tx, ty, cx, cz } of this.broad(kind)) {
      sph.center.set(cx, 60, cz); sph.radius = 3000;
      const near = (kind === 'f' ? gcell : bcell).get(k); if (!frustum.intersectsSphere(sph)) continue;
      const ex = cp.x - cx, ez = cp.z - cz, d = Math.sqrt(ex * ex + cp.y * cp.y + ez * ez), t = this.get(kind, tx, ty, k)!; this.want(t, d * 0.5 + (kind === 'l' ? 3000 : 0)); (t as any).gcell = (t as any).bcell = near; const covered = !!near && near.every((v) => v >= 1) && (kind === 'f' || d + 2900 < BB * 0.68);
      if (t.state === 2 && !covered) { for (const o of t.objs) { o.visible = true; if (kind === 'l' && d < MID * 1.6) this.casters.push(o); } } else if (t.state !== 2) { miss++; if (kind === 'l' && tooSmall(d, pxScale, innerHeight)) specks++; }
    }
    // Distant terrain and skyline: once the first view is in, fetch what lies around it too, nearest first, so that no flight outruns the ground. Not the whole city:
    // that is most of what a visit would download, for ground most visitors never see. What is there already stays.
    if (this.loadedOnce && q >= 0.7 && this.queue.length === 0 && this.inflight < 3) for (const kind of ['f', 'l'] as const) { const next: [number, Tile][] = []; for (const { k, tx, ty } of this.broad(kind)) { const t = this.get(kind, tx, ty, k)!, away = Math.hypot(t.cx - focus.x, t.cz - focus.z); if (t.state === 0) { if (away < AROUND) next.push([away, t]); } else t.used = this.frame; } next.sort((x, y) => x[0] - y[0]); for (const [away, t] of next.slice(0, 2)) this.want(t, 9e5 + away); }
    if (this.heightData) this.stand(cam, frustum, q); // not before the heights are in
    this.waterInView = water || this.seaInView(cam);
    this.pending = miss + this.ready.length; if (this.frame > 5) { if (miss === specks) this.whole = true; if (miss === 0) this.loadedOnce = true; if (this.rough && (this.whole || (this.opened ??= performance.now()) < performance.now() - 15000)) this.fill(); }
    this.pump(); if (this.frame % 120 === 0) this.evict();
    this.sea?.position.set(0, U.uTide.value, 0); // not there yet when looking ahead
    U.uTreeR.value = this.showTrees ? TREE : 0; castR.value = (TREE / this.reach) * 0.6 - INNER; YARD.x = DRIVES * q - INNER; YARD.y = BG; U.uSmallR.value.set(SHRUBS * q * this.more - INNER, POLES * q * this.more - INNER, 2300 * far - INNER); U.uLampR.value = TREE; treeUniforms.uMidR.value = MIDT; treeUniforms.uShadR.value = MIDT ? SHADE_TREE * q * this.more : 0; treeUniforms.uKeep.value = 1; if (!this.close.mesh.parent) this.group.add(this.close.mesh); this.close.pick(cam, frustum, wood, this.quality, this.built, this.reach);
  }
  /** Pools of light and shade around the view, for the light map. */ readonly pools: THREE.Mesh[] = []; /** Holiday lights there. */ readonly strings: THREE.Points[] = [];
  /** Lamps, their light on the ground and their posts, on a tile of trees: x, height of the ground and z over SC, and the kind. */
  private lampsTo(t: Tile, l: Int16Array) {
    const kinds = new Uint8Array(l.length / 4).map((_, i) => lampKind(l[i * 4 + 3])), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(l, 4, true)); /* kept on this side too: the posts are made from it */ g.setAttribute('lamp', new THREE.BufferAttribute(kinds, 1, true)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20 / SC, 0), LAMPS_IN / SC);
    const o = new THREE.Points(g, lampMaterial); o.position.set(t.cx, 0, t.cz); o.scale.setScalar(SC); o.renderOrder = 30; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.userData.lamp = true; this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true);
    const lg = lampGlow(l, SC, 32767, (x, z) => this.height(x + t.cx, z + t.cz)), gm = glowMesh(lg.rows, lg.kinds, new THREE.Vector3(t.cx, 0, t.cz), LAMPS_IN); if (gm) { this.group.add(gm); t.objs.push(gm); gm.updateMatrixWorld(true); (t as any).lampAt = [...((t as any).lampAt ?? []), ...lampsOf(l, SC, 32767)]; }
    if (this.meta.lamps) { const po = poleMesh(o); this.group.add(po); t.objs.push(po); }
  }
  /** Lights for the car parks of a tile, but where the map has some near by, or a tree stands in the way. */
  private mastsOf(t: Tile, g: Tile) {
    const m = (g as any).masts as Float32Array | undefined; if (!m || !this.meta.lamps || !this.heightData || (t as any).masted) return; (t as any).masted = true; const near = ((t as any).lampAt ?? []) as { x: number; z: number }[], trees = (t.objs.find((o) => o.userData.n && !o.userData.boughs) as THREE.Mesh | undefined)?.geometry.getAttribute('inst')?.array as Int16Array | undefined, out: number[] = [], free = trees ? untreed(m, trees, TREE_UNIT) : null;
    for (let i = 0; i < m.length; i += 3) { const x = m[i], z = m[i + 2]; if (free?.[i / 3] === 0 || Math.max(Math.abs(x), Math.abs(z)) > 505 || near.some((q) => Math.hypot(q.x - x, q.z - z) < 24)) continue; out.push(Math.round((x / SC) * 32767), Math.round((Math.max(0, this.height(x + t.cx, z + t.cz)) / SC) * 32767), Math.round((z / SC) * 32767), LOT_LIGHT); }
    if (out.length) { this.lampsTo(t, Int16Array.from(out)); this.built++; }
  }
  /** The shade that lamps make behind a tile's trees. Worked out at night only, once, and one tile at a time. */
  private shadeOf(t: Tile) {
    const at = `${t.tx}_${t.ty}`, b = this.tiles.get(`b${at}`) as any; if (lawn.value && this.workers.length && this.have.b?.has(at) && (b?.state !== 2 || (b.paved && !b.drives))) return; this.freeOf(t); // bulbs and shade go where the trees end up
    const l = (t as any).lampAt, o = t.objs.find((o) => o.userData.n && !o.userData.boughs) as THREE.Mesh | undefined; if (!l || !o || (t as any).shaded || this.frame % SHADE_EVERY) return; if (this.shadedAt === this.frame) return;
    this.shadedAt = this.frame; (t as any).shaded = true; const job: ShadeJob = { lamps: l, inst: o.geometry.getAttribute('inst').array as Int16Array, crown: o.geometry.getAttribute('crown')?.array as Uint8Array | undefined, unit: TREE_UNIT };
    const put = (s: ReturnType<typeof shades>) => { if (t.state !== 2 || !t.objs.includes(o)) return; const m = shadeMesh(s, o.position); if (m) { this.group.add(m); t.objs.push(m); this.built++; } };
    if (this.workers.length) this.work<{ s: ReturnType<typeof shades> }>({ shade: job }).then((d) => this.ready.push(() => put(d.s))).catch(() => put(shadesOf(job))); else put(shadesOf(job));
  }
  private shadedAt = -1;
  private platOf = (t: Tile) => (platted?.has(`${t.tx}_${t.ty}`) ? `${CITY.lots}/${t.tx}_${t.ty}.json` : undefined);
  /** Whose yard is where on a tile. Kept with its houses, as the ground can go and come back without them. */
  private lotsOf(t: Tile, l: Lots | null) {
    (t as any).lots?.forEach((x: THREE.Texture) => x.dispose()); (t as any).lots = undefined; if (!l) return;
    const map = new THREE.DataTexture(l.map, CELLS, l.map.length / CELLS / 4), table = new THREE.DataTexture(l.table, 128, l.rows, THREE.RGBAFormat, THREE.FloatType); map.needsUpdate = table.needsUpdate = true; (t as any).lots = [map, table];
  }
  private edging = false;
  /** A yard goes on over the edge of a tile: divide the land again with the houses next door, when those have come. One tile at a time. */
  private edgesOf(t: Tile) {
    const ground = (this.tiles.get(`g${t.tx}_${t.ty}`) as any)?.under as Uint8Array | undefined; if (this.edging || !this.workers.length || !ground) return; const own = (t as any).homes as Home[], near: Home[] = []; (t as any).edges = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const n = a || b ? this.tiles.get(`b${t.tx + a}_${t.ty + b}`) : undefined, h = (n as any)?.homes as Home[] | undefined; if (n && h) near.push(...nextDoor(h, n.cx - t.cx, n.cz - t.cz)); }
    if (!near.length || near.length === (t as any).beside) return; (t as any).beside = near.length; this.edging = true;
    const id = ++this.jid; new Promise<any>((ok, no) => { this.jobs.set(id, { ok, no }); this.workers[id % this.workers.length].postMessage({ id, edges: { homes: [...own, ...near], url: this.platOf(t), ground } }); }).then((d) => this.ready.push(() => { this.edging = false; if (t.state === 2 && (t as any).homes === own) this.lotsOf(t, d.l); })).catch(() => { this.edging = false; });
  }
  /** Moves the trees of a tile out of its driveways, once both are there. */
  private freeOf(t: Tile) {
    const drives = (this.tiles.get(`b${t.tx}_${t.ty}`) as any)?.drives as Drive[] | undefined; if (!drives || (t as any).shaded || (t as any).freed === drives) return; (t as any).freed = drives;
    const a = (t.objs.find((o) => o.userData.n && !o.userData.boughs) as THREE.Mesh | undefined)?.geometry.getAttribute('inst') as THREE.InstancedBufferAttribute | undefined; if (a && freeDrives(a.array as Int16Array, drives, (x, z) => this.height(x + t.cx, z + t.cz))) a.needsUpdate = true;
  }
  /** The driveways of a tile's houses: once, one tile at a time, when both its houses and its streets are there. */
  private drivesOf(t: Tile, g: Tile) {
    const w = (t as any).walls as Float32Array | undefined, u = (g as any).under as Uint8Array | undefined, s = (g as any).streets as Float32Array | undefined; if (!w || !t.info || !u || !s || (t as any).paved || !this.workers.length || !platted) return;
    const asked = {}; (t as any).paved = asked; if ((t as any).lit) (t as any).walls = undefined; // a tile let go and loaded again asks anew: what comes for the old one is dropped
    const id = ++this.jid; new Promise<any>((ok, no) => { this.jobs.set(id, { ok, no }); this.workers[id % this.workers.length].postMessage({ id, yards: { info: t.info, walls: w, streets: s, ground: u, url: this.platOf(t) } }); }).then((d) => this.ready.push(() => {
      const y = d.y as Yards; if ((t as any).paved !== asked || t.state !== 2) return; (t as any).tally = y.tally; (t as any).drives = y.drives;
      (t as any).homes = y.homes; this.lotsOf(t, y.lots); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const n = this.tiles.get(`b${t.tx + a}_${t.ty + b}`) as any; if (n?.homes) n.edges = true; }
      const high = (x: number, z: number) => this.height(x + t.cx, z + t.cz); const gone = () => (t as any).paved !== asked || t.state !== 2;
      // the rest one after the other, as the time of each picture allows
      for (const make of [() => shrubMesh(y.garden.plants, high), () => doorMesh(y.garden.doors, high)]) this.ready.push(() => { const s = gone() ? null : make(); if (!s) return; s.position.set(t.cx, 0, t.cz); s.renderOrder = 8; s.visible = false; s.matrixAutoUpdate = false; s.updateMatrix(); this.group.add(s); t.objs.push(s); s.updateMatrixWorld(true); });
      const work = pavingBy(y.drives, high, y.garden.strips), lay = () => { if (gone()) return; const end = performance.now() + 2; let r = work.next(); while (!r.done && performance.now() < end) r = work.next(); if (!r.done) { this.ready.push(lay); return; } const q = r.value; if (!q) return;
      const o = new THREE.Mesh(geom(q.p, q.a, q.i, 740), this.mats.overlay); o.userData.yard = { at: performance.now() }; this.parted(o, t); o.position.set(t.cx, 0, t.cz); o.scale.setScalar(SC); o.renderOrder = 2; o.matrixAutoUpdate = false; o.updateMatrix(); o.visible = false; this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true); this.built++; }; this.ready.push(lay);
    })).catch(() => { if ((t as any).paved === asked) (t as any).drives = []; /* the houses stay without */ });
  }
  /** The outside lights of a tile's houses, which need its streets to know the front. Like the shade: at night, once, one tile at a time. */
  private porchesOf(t: Tile) {
    const w = (t as any).walls as Float32Array | undefined; if (!w || !t.info || (t as any).lit || this.shadedAt === this.frame) return; const g = this.tiles.get(`g${t.tx}_${t.ty}`); if (this.have.g?.has(`${t.tx}_${t.ty}`) && g?.state !== 2) return;
    this.shadedAt = this.frame; (t as any).lit = true; if ((t as any).paved || !lawn.value) (t as any).walls = undefined; const info = t.info, job: PorchJob = { info, walls: w, streets: (g as any)?.streets ?? new Float32Array(0) };
    const put = (p: ReturnType<typeof porches>) => { if (t.state !== 2 || t.info !== info) return; const m = glowMesh(p.rows, p.kinds, new THREE.Vector3(t.cx, 0, t.cz), 940); if (m) { this.group.add(m); m.updateMatrixWorld(true); t.objs.push(m); this.built++; } }, here = () => put(porches(job.info, job.walls, job.streets));
    if (this.workers.length) this.work<{ p: ReturnType<typeof porches> }>({ porch: job }).then((d) => this.ready.push(() => put(d.p))).catch(here); else here();
  }
  /** The same trees as a tile's crowns, from the same numbers, with their boughs. Made when the tile first comes near enough. */
  private fadesIn(o: THREE.Mesh, t: Tile) { o.onBeforeRender = (_r, _s, _c, _g, mat: any) => { const u = mat.uniforms?.uBorn; if (!u) return; const v = this.come(t); if (u.value !== v) { u.value = v; mat.uniformsNeedUpdate = true; } }; }
  private boughsOf(t: Tile, o: THREE.Mesh): THREE.Mesh {
    if (o.userData.twin) return o.userData.twin; const g = new THREE.InstancedBufferGeometry(), from = o.geometry; for (const k of ['position', 'off', 'leaf']) g.setAttribute(k, this.boughs.getAttribute(k)); for (const k of ['inst', 'crown', 'rank']) if (from.getAttribute(k)) g.setAttribute(k, from.getAttribute(k)); g.boundingSphere = from.boundingSphere;
    const w = new THREE.Mesh(g, boughMaterial); this.fadesIn(w, t); w.position.copy(o.position); w.renderOrder = 8; w.visible = false; w.matrixAutoUpdate = false; w.updateMatrix(); w.userData.boughs = true; w.userData.depth = boughDepth; w.userData.n = o.userData.n; this.group.add(w); w.updateMatrixWorld(true); t.objs.push(w); o.userData.twin = w; return w;
  }
  /** How many times further out than usual the ground, buildings and trees are drawn in full: the visitor's choice, for a fast computer. */
  /** The visitor's choice of detail distance, the least the quality asks for, and how much farther out than usual small things are drawn. */ chosen = 1; least = 1; more = 1;
  get reach() { return Math.max(this.chosen, this.least); } set reach(v: number) { this.chosen = v; }
  private evict() {
    const list = [...this.tiles.values()].filter((t) => t.state === 2 && t.kind !== 'f' && t.kind !== 'l').sort((a, b) => a.used - b.used); let bytes = list.reduce((s, t) => s + t.bytes, 0); const cap = Math.min(6e9, this.budget * Math.min(1, this.quality) * this.reach ** 2);
    for (const t of list) { if (bytes < cap || this.frame - t.used < 240) break; bytes -= t.bytes; this.drop(t); }
  }
  /** March a ray through building boxes of loaded tiles. Returns the first building hit; its id is the tile and the record's place in it. */
  // ---- the city in a chosen year. A city may bake, beside its tiles, the year of the building each vertex belongs to
  // (years/meta.json and years/<kind>/<tx>_<ty>.bin, runs of [count, year] as uint16 pairs). Nothing is fetched until asked for.
  private yearOn = false; private yearMeta: { v: string; from: number; to: number; tiles: Record<string, string[]> } | null | undefined; private yearHas = new Set<string>();
  /** The span of years this city can show, or null when it has none baked. */
  async yearSpan(): Promise<{ from: number; to: number } | null> {
    if (this.yearMeta === undefined) { try { const r = await fetch('/city/years/meta.json', { priority: 'low' }); this.yearMeta = r.ok ? await r.json() : null; } catch { this.yearMeta = null; } for (const [k, l] of Object.entries(this.yearMeta?.tiles ?? {})) for (const key of l) this.yearHas.add(k + key); }
    return this.yearMeta ? { from: this.yearMeta.from, to: this.yearMeta.to } : null;
  }
  /** Show only what stood in a year; null for the city as it is. Buildings of unknown age always show. */
  async showYear(y: number | null) {
    if (y != null && !(await this.yearSpan())) return; U.uYear.value = y ?? 9999; if (y == null || this.yearOn) return;
    this.yearOn = true; for (const t of this.tiles.values()) if ((t as any).bmesh) void this.dated(t);
  }
  private async dated(t: Tile) {
    const m = (t as any).bmesh as THREE.Mesh | undefined, key = `${t.tx}_${t.ty}`; if (!m || (t as any).dated || !this.yearHas.has(t.kind + key)) return; (t as any).dated = true;
    try {
      const r = await fetch(`/city/years/${t.kind}/${key}.bin?v=${this.yearMeta!.v}`); if (!r.ok) return; const runs = new Uint16Array(await r.arrayBuffer()), n = m.geometry.getAttribute('pos4')?.count ?? 0, a = new Uint8Array(n * 4); let v = 0;
      for (let i = 0; i + 1 < runs.length && v < n; i += 2) { const y = runs[i + 1], end = Math.min(n, v + runs[i]); if (y) for (; v < end; v++) { a[v * 4] = y & 255; a[v * 4 + 1] = y >> 8; } else v = end; }
      if ((t as any).bmesh === m) m.geometry.setAttribute('yr4', once(new THREE.BufferAttribute(a, 4, true)));
    } catch { (t as any).dated = false; }
  }
  pick(ray: THREE.Ray): { id: string; name: string; x: number; z: number; base: number; top: number; box: [number, number, number, number]; point: THREE.Vector3 } | null {
    // A few models are whole complexes or bridges, with boxes hundreds of metres wide that a ray enters long before it
    // reaches anything. One of those is only the answer when no ordinary building is hit.
    let best: any = null, bt = Infinity, wide: any = null, wt = Infinity; const o = ray.origin, d = ray.direction;
    for (const t of this.tiles.values()) {
      if (!t.info || t.state !== 2 || this.frame - t.used > 5) continue;
      const hit = new THREE.Sphere(new THREE.Vector3(t.cx, 60, t.cz), 820); if (!ray.intersectsSphere(hit)) continue;
      const I = t.info; for (let k = 0; k < I.length; k += 7) {
        const x0 = t.cx + I[k] / 4, z1 = t.cz - I[k + 1] / 4, x1 = t.cx + I[k + 2] / 4, z0 = t.cz - I[k + 3] / 4, y0 = I[k + 4] / 4, y1 = I[k + 5] / 4; const big = x1 - x0 > 250 || z0 - z1 > 250 || z1 - z0 > 250; let lo = 0, hi = big ? wt : bt;
        let a = (x0 - o.x) / d.x, b = (x1 - o.x) / d.x; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); a = (z0 - o.z) / d.z; b = (z1 - o.z) / d.z; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); a = (y0 - o.y) / d.y; b = (y1 - o.y) / d.y; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
        if (big) { if (lo <= hi && lo < wt) { wt = lo; wide = { id: `${t.key}:${k / 7}`, name: t.names?.[I[k + 6]] ?? '', x: (x0 + x1) / 2, z: (z0 + z1) / 2, base: y0, top: y1, box: [x0, z0, x1, z1], point: o.clone().addScaledVector(d, lo) }; } continue; }
        if (lo <= hi && lo < bt) { bt = lo; best = { id: `${t.key}:${k / 7}`, name: t.names?.[I[k + 6]] ?? '', x: (x0 + x1) / 2, z: (z0 + z1) / 2, base: y0, top: y1, box: [x0, z0, x1, z1], point: o.clone().addScaledVector(d, lo) }; }
      }
    }
    return best ?? wide;
  }
  /** Where a ray meets the ground (or water). */
  ground(ray: THREE.Ray, out = new THREE.Vector3()): THREE.Vector3 | null {
    if (ray.direction.y > -0.01) return null; let y = 10;
    for (let i = 0; i < 5; i++) { const t = (y - ray.origin.y) / ray.direction.y; out.copy(ray.origin).addScaledVector(ray.direction, t); y = Math.max(0, this.height(out.x, out.z)); }
    return out;
  }
  stats() { let n = 0, b = 0; for (const t of this.tiles.values()) if (t.state === 2) { n++; b += t.bytes; } return { tiles: n, mb: Math.round(b / 1e6), queue: this.queue.length, pending: this.pending }; }
}
