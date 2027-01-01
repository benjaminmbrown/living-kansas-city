import type { Listing } from './engine/listings.ts';
import { readView } from './engine/camera.ts';
import { Tours } from './live/tours.ts';
import { Future } from './live/future.ts';
import { PastMaps } from './live/pastmaps.ts';
import { Overlays } from './live/overlays.ts';
import './style.css';
import * as THREE from 'three';
import { Engine, SoftwareOnly } from './engine/engine.ts';
import { isPhone } from './engine/device.ts';
import { U } from './engine/env.ts';
import { amounts, readChosen } from './engine/effects.ts';
import { lookOf } from './engine/looks.ts';
import { applySky, DAYLIGHT, leaves, fieldDay, phenology } from './engine/sky.ts';
import { Weather } from './engine/weather.ts';
import { Outings } from './ui/outings.ts';
import { KINDS as VOICES } from './sound/rec.ts';
import { Sounds, type Sources } from './sound/sounds.ts';
import { blowing, drops, falling, flakes, radarRate, snowTry, TRIES } from './live/falling.ts';
import { agrees, cover, storm, usable, type CloudFeed, type Radar } from './live/clouds.ts';
import { Live } from './live/store.ts';
import { Fleet } from './live/fleet.ts';
import { World } from './live/world.ts';
import { SEASON, layer, layerOfEntity, mode, setPresence } from './live/layers.ts';
import { paintBulbs, setPlays } from './engine/decor.ts';
import { outdated, script } from './live/fresh.ts';
import { App, VIEWS, type Poi } from './ui/app.ts';
import { startAnalytics, consentCard } from './ui/analytics.ts';
import { track } from './ui/actions.ts';
import { watchUse } from './ui/usage.ts';
import { countTours } from './ui/counted.ts';
import { cutOff } from './ui/steady.ts';
import { visitReady, visitsOn } from './ui/visits.ts';
import { Clock } from './ui/clock.ts';
import { type CourseFile, Golf } from './live/golf.ts';
import { Golfers, type Heard } from './live/golfers.ts';
import { Pins } from './live/kinds.ts';
import { Districts, cover as cover3 } from './live/districts.ts';
import { fillWay, strip, wayMesh } from './live/ways.ts';
import { Areas } from './live/areas.ts';
import { Raceway } from './live/raceway.ts';
import { Trains, type TrainFile } from './live/trains.ts';
import { loadSilt } from './engine/water.ts';
import { loadCanopy, loadGlow, loadPits } from './engine/canopy.ts';
import { Monuments, type MonumentsFile } from './live/monuments.ts';
import { Stands, type StandsFile } from './live/stands.ts';
import { Tanks, type Tank } from './live/tanks.ts';
import { Power, powerName } from './live/power.ts';
import { type RouteFile, routeName, routeNet, shields } from './live/routes.ts';
import { Network, powerNet, type RailFile, railName, railNet } from './live/network.ts';
import { Signs, signName } from './live/signs.ts';
import { busyAt } from './live/traffic.ts';
import { Shelf } from './live/keep.ts';
import { Boats, type BoatFile } from './live/boats.ts';
import { lawn } from './engine/ground.ts';
import { Herds, type HerdFile } from './live/herds.ts';
import { Fountains, type FountainsFile } from './live/fountains.ts';
import { Parkland, type ParklandFile } from './live/parkland.ts';
import { Barriers, Beds, type BarrierIndex, Furniture, Graves, type FurnitureFile, KINDS } from './live/furniture.ts';
import { type Now, People, type PeopleFile } from './live/people.ts';
import { Parked, type DrivewayIndex } from './live/parked.ts';
import { Pitches, type PitchFile } from './live/pitches.ts';
import { Bridges } from './live/bridges.ts';
import { Rides, type RidesFile } from './live/rides.ts';
import { Zoo, type ZooFile } from './live/zoo.ts';
import { cover as footprint, Works, type WorksFile } from './live/works.ts';
import { Bare } from './live/bare.ts';
import { Rounds } from './live/rounds.ts';
import { Pushbacks, type Moves } from './live/pushback.ts';
import { LotLines } from './live/lotlines.ts';
import { Sites, type SiteFile } from './live/sites.ts';
import { Cars } from './live/cars.ts';
import { pickMover } from './live/movers.ts';
import { Towers, key, type TowerSet } from './live/towers.ts';
import { Crossbucks, type CrossingFile } from './live/crossbucks.ts';
import { Roadside } from './live/roadside.ts';
import { Waters } from './live/waters.ts';
import { Labels, type Place } from './ui/labels.ts';
import { Names } from './live/names.ts';
import { Communities } from './live/community.ts';
import { toLat, toLon, toX, toZ } from '../../shared/geo.ts';
import { h, hourIn } from './ui/dom.ts';
import { CITY, isPlain } from '../../shared/city.ts';
const SQUARES = CITY.labels?.squares ? new RegExp(CITY.labels.squares) : null;

const boot = document.querySelector('.boot') as HTMLElement, ink = boot.querySelector('.ink') as SVGPathElement;
const prog = (s: string, k: number) => { boot.querySelector('p')!.textContent = s; ink.style.strokeDashoffset = String(1 - Math.min(1, k)); };
prog('Laying out the streets', 0.06);
/** Shown when the city cannot run here: the film, and a way to try anyway. */
function fallback(why: string, retry: string, short = 'no-webgl'): never {
  if (visitsOn()) { startAnalytics(); track('failed', { why: short }); }
  const f = h('div', { class: 'fall' }, h('video', { src: '/media/preview.mp4', poster: '/media/poster.jpg', autoplay: true, muted: true, loop: true, playsInline: true }), h('div', {}, h('h1', {}, CITY.title), h('p', {}, why), retry ? h('button', { onclick: () => { try { sessionStorage.setItem('lb.force', '1'); sessionStorage.removeItem('lb.lost'); } catch { /* ignore */ } location.reload(); } }, retry) : null));
  // a city without a film shows its still picture and does not mention a film
  f.querySelector('video')!.addEventListener('error', (e) => { const still = h('img', { src: '/media/poster.jpg', alt: CITY.title }); still.addEventListener('error', () => still.remove()); (e.currentTarget as HTMLElement).replaceWith(still); const p = f.querySelector('p'); if (p) p.textContent = why.replace(/ Here is a short film of .*$/, ''); });
  f.querySelector('video')!.muted = true; document.body.append(f); boot.remove(); (window as any).lb = { fallback: why }; throw new Error(why);
}
const sess = (k: string) => { try { return sessionStorage.getItem('lb.' + k); } catch { return null; } };
if (matchMedia('(pointer: coarse)').matches && cutOff(() => sessionStorage, window, document)) try { sessionStorage.setItem('lb.lost', String(+(sess('lost') ?? 0) + 1)); sessionStorage.removeItem('lb.force'); } catch { /* ignore */ }
if (+(sess('lost') ?? 0) >= 2 && !sess('force')) fallback('This device ran out of graphics memory. Here is a short film of the city instead.', 'Try it anyway', 'memory');
const pref = (k: string, d: any) => { try { return JSON.parse(localStorage.getItem('lb.' + k) ?? 'null') ?? d; } catch { return d; } };
const canvas = document.getElementById('city') as HTMLCanvasElement;
// (the engine builds its shaders at once, and for a view right above a street other ones: see City.straight)
const hash = readView(location.hash.slice(1)) ?? readView(new URLSearchParams(location.search).get('v') ?? ''); 
let en!: Engine;
try { en = new Engine(canvas, !!sess('force'), !!hash && hash.pose.dist < 2500); } catch (e) { fallback(e instanceof SoftwareOnly ? 'This browser is drawing without a graphics card, so the live city would crawl. Here is a short film of it.' : /* also what a browser says for a while after the graphics driver was reset, by a game for one */ 'The live city needs WebGL 2 and could not get it from this browser. If the city has worked here before, restart the browser and try again. Here is a short film of it.', e instanceof SoftwareOnly ? 'Try it anyway' : 'Try again', e instanceof SoftwareOnly ? 'software' : 'no-webgl'); }
if (sess('lost') && pref('quality', 'auto') === 'ultra') try { localStorage.setItem('lb.quality', JSON.stringify('high')); } catch { /* ignore */ }
en.setQuality(sess('lost') ? 'mini' : pref('quality', 'auto')); en.city.reach = sess('lost') ? 1 : Math.min(3, Math.max(1, Number(pref('reach', 1)) || 1)); U.uGlow.value = pref('glow', en.tier === 'high' || en.tier === 'ultra') ? 1 : 0; { const kept = readChosen(pref('effects', null)); if (!kept.focus && !pref('dof', true)) kept.focus = [false, 1]; en.post.fx = amounts(kept); en.post.look = lookOf(pref('look', null)); } U.uPlain.value = pref('plain', false) ? 1 : 0;
// first view: the city's own choice, with a wider one for a phone if it gives one
const OPENING = isPhone() ? CITY.view.openPhone ?? CITY.view.open : CITY.view.open, OPEN_FROM = CITY.view.from ?? { dist: OPENING.dist * 1.22, az: OPENING.az - 16, tilt: OPENING.tilt + 5 }, FLY = CITY.view.flySeconds ?? 7;
// shareable camera in the URL hash
// shared links carry it in ?v= too, because Facebook and others drop the hash
en.rig.snap(hash ? hash.pose : { ...OPENING, ...OPEN_FROM });
{ const m = pref('decorMoves', null); if (typeof m === 'boolean') setPlays(m); }
if (SEASON) { en.city.decor = { share: SEASON.share, trees: SEASON.trees, all: (SEASON.all ?? []).map((p) => [toX(p.lon), toZ(p.lat), p.r]) }; paintBulbs(SEASON.sets, SEASON.all?.[0]?.colors); en.onFrame.push(() => { en.city.showDecor = layer('decor').on; }); }
try { await en.city.init((s) => prog(s === 'terrain' ? 'Raising the land' : s, 0.3)); } catch (e) { prog('The city files could not be loaded. Retrying shortly.', 0.06); setTimeout(() => location.reload(), 12000); throw e; }
prog('Finding everyone', 0.5);
const live = new Live(), fleet = new Fleet(en), world = new World(en, live, fleet), weather = new Weather(en), labels = new Labels(en), clock = new Clock(live, fleet, world); world.time = () => clock.now(); setPresence((id) => live.entities.has(id) || live.events.has(id));
document.body.insertBefore(labels.el, document.getElementById('ui')); labels.on = pref('labels', true);
// the two layers that are weather, not things: the clouds overhead and the radar drape
weather.cloudsOn = layer('clouds').on;
const radar = () => { weather.cloudsOn = layer('clouds').on; const on = layer('radar').on, r: any = live.get('radar'), m = weather.radar, u = r?.url, b = r?.bounds; m.visible = false; if (!on || !u || !b || u.includes('{')) return; const [w, s, e, n] = Array.isArray(b) ? b : [b.west, b.south, b.east, b.north]; new THREE.TextureLoader().load('/api/img?u=' + encodeURIComponent(u), (t) => { (m.material as THREE.ShaderMaterial).uniforms.t.value?.dispose?.(); (m.material as THREE.ShaderMaterial).uniforms.t.value = t; const x0 = toX(w), x1 = toX(e), z0 = toZ(n), z1 = toZ(s); m.position.set((x0 + x1) / 2, 900, (z0 + z1) / 2); m.scale.set(x1 - x0, 1, z1 - z0); m.visible = layer('radar').on; }, undefined, () => setTimeout(() => { if (live.get<any>('radar')?.url === u) radar(); }, 20000)); };
// where a feed has a recent satellite picture, it places the clouds; otherwise they are drawn as before
let rainImg: (Radar & { url: string; t: number }) | null = null, rainAsked = '';
const pixels = (im: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
/** the radar picture as numbers, whether or not its layer is on: rain says where the cloud is deep. Older than half an hour, it says nothing. */
function rain(): Radar | null {
  const r: any = live.get('radar'), u = r?.url, b = r?.bounds;
  if (u && b && !u.includes('{') && rainAsked !== u) { rainAsked = u; const im = new Image(), [west, south, east, north] = Array.isArray(b) ? b : [b.west, b.south, b.east, b.north], t = r.frames?.at?.(-1)?.t ?? live.now(); im.onload = () => { rainImg = { url: u, t, w: im.width, h: im.height, rgba: pixels(im), bounds: { west, south, east, north } }; }; im.onerror = () => setTimeout(() => { if (rainAsked === u) rainAsked = ''; }, 20000); im.src = '/api/img?u=' + encodeURIComponent(u); }
  return rainImg && live.now() - rainImg.t < 30 * 60e3 ? rainImg : null;
}
let satImg: { url: string; t: number; w: number; h: number; rgba: Uint8ClampedArray } | null = null, satAsked = '', satKey = '';
function satellite() {
  const f = live.get<CloudFeed>('clouds'), w: any = clock.weather(), air: number | undefined = w?.tempC;
  if (!weather.cloudsOn || !clock.isLive || clock.preview || clock.season || clock.day != null || !usable(f, live.now()) || air === undefined) { if (satKey) { satKey = ''; weather.satellite(null); } return; }
  if (satImg?.url !== f.url) {
    if (satAsked !== f.url) { satAsked = f.url; const im = new Image(); im.onload = () => { satImg = { url: f.url, t: f.t, w: im.width, h: im.height, rgba: pixels(im) }; }; im.onerror = () => setTimeout(() => { satAsked = ''; }, 60000); im.src = '/api/img?u=' + encodeURIComponent(f.url); }
    if (satImg && live.now() - satImg.t > f.maxAgeMs && satKey) { satKey = ''; weather.satellite(null); }
    return; // the last picture stays until the new one is in, or until it is too old
  }
  const wet = rain(), key = [f.url, Math.round(air), w.cloud, wet ? rainImg!.url : ''].join(); if (key === satKey) return; satKey = key;
  const data = cover(satImg.rgba, satImg.w, satImg.h, f.grey, air), b = f.bounds, x0 = toX(b.west), x1 = toX(b.east), z0 = toZ(b.north), z1 = toZ(b.south);
  weather.satellite(data && agrees(data, satImg.w, satImg.h, -x0 / (x1 - x0), -z0 / (z1 - z0), w.cloud) ? { data, deep: storm(satImg.rgba, satImg.w, satImg.h, f.grey, air, b, wet), w: satImg.w, h: satImg.h, x0, z0, x1, z1 } : null);
}
setInterval(satellite, 1000);
// neighbourhood outline
const hoodLine = wayMesh(6, false, 46), hoodTint = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.12, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false })); hoodTint.renderOrder = 34; hoodTint.frustumCulled = false; hoodTint.visible = false; en.scene.add(hoodTint, hoodLine);
en.onFrame.push(() => { if (!hoodLine.visible) return; const day = 1 - U.uLamps.value; hoodLine.material.uniforms.uMpp.value = en.mpp; hoodLine.material.uniforms.uDay.value = day * 0.35; hoodLine.material.uniforms.uFaint.value = 0.55 + 0.45 * day; hoodTint.visible = day > 0.05; hoodTint.material.opacity = 0.045 * day; });
type Ring = [number, number][];
/** The outline of a town, neighborhood or complex, laid on the ground: a wide line with a dark edge, and a light tint inside. */
const drawHood = (rings: Ring | Ring[] | null) => {
  hoodLine.visible = hoodTint.visible = !!rings?.length; if (!rings?.length) return; const P: number[] = [], C: number[] = [], O: number[] = [], T: number[] = [];
  const laid = (typeof rings[0][0] === 'number' ? [rings as Ring] : rings as Ring[]).filter((r) => r.length > 2).map((r) => { const q: [number, number, number][] = []; r.forEach(([x, y], i) => { const [a, b] = r[Math.max(0, i - 1)], n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 40)); for (let k = i ? 1 : n; k <= n; k++) { const u = a + ((x - a) * k) / n, z = -(b + ((y - b) * k) / n); q.push([u, en.city.height(u, z) + 3, z]); } }); return q; });
  for (const q of laid) strip(q, [0.08, 0.05, 0.02, 0.8], -6, P, C, O); for (const q of laid) strip(q, [1, 0.76, 0.24, 1], 6, P, C, O); for (const t of cover3(laid)) T.push(...t);
  fillWay(hoodLine, P, C, O); hoodTint.geometry.dispose(); hoodTint.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(T, 3));
};
const future = new Future(en.scene); void en.city.full.then(() => future.load()).then((any) => { if (any && app.wantsFuture()) void future.show(true); });
const tours = new Tours(en.scene, (x, z) => en.city.height(x, z)); void en.city.full.then(() => tours.load()).then(() => countTours(tours.tours.map((t) => t.id)));
const past = new PastMaps(en.scene, (x, z) => en.city.height(x, z), () => ({ x: en.rig.pose.x, z: en.rig.pose.z, mpp: en.mpp })); void en.city.full.then(() => past.load()); setInterval(() => { if (past.current) past.update(); }, 400);
const overlays = new Overlays(en.scene, (x, z) => en.city.height(x, z)); void en.city.full.then(() => overlays.load()).then((any) => { if (any) overlays.sync(); });
// a deploy restarts the server, so a stream that comes back is the moment to ask whether this page is an old one
const mine = script(document.documentElement.outerHTML); let met = false; live.onState.push(() => { if (!live.connected) return; if (met) void outdated(mine).then((old) => { if (old) app.renew(); }); met = true; });
startAnalytics(); watchUse(); { const ways = new Set<string>(); en.rig.onWay = (how) => { if (!ways.has(how)) { ways.add(how); track('move', { how }); } }; } // how the view is moved: each way once a page
/** What nobody misses in the first seconds waits until the first view is whole, so that on a slow line it does not hold the city up: or until the visitor does something, opens a link to one item, or has waited long enough. */
const settled = new Promise<void>((go) => { if (new URLSearchParams(location.search).has('item')) go(); setTimeout(go, 25000); for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => go(), { once: true, capture: true }); en.onFrame.push(() => { if (en.city.whole) go(); }); });
const fetched = <T>(url: string): Promise<T> => fetch(url, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
const patiently = <T>(url: string): Promise<T> => settled.then(() => fetched<T>(url));
const pins = new Pins(en, document.getElementById('ui')!); en.onFrame.push(() => pins.update());
const app = new App(en, live, fleet, world, clock, { radar, drawHood, plain: (v) => (U.uPlain.value = v ? 1 : 0), overlays: () => overlays.sync(), past, future, tours }); app.pins = pins; app.learnYears(); app.hoods = en.city.meta.hoods; app.communities = CITY.labels?.names ? new Communities(CITY.labels.names) : null; app.labelsOn = () => labels.on; app.setLabels = (v) => { labels.on = v; try { localStorage.setItem('lb.labels', JSON.stringify(v)); } catch { /* ignore */ } };
fetch('/api/sources', { priority: 'low' }).then((r) => r.json()).then((l) => app.setNames(l)).catch(() => {});
fetch('/city/places.json?v=' + en.city.version, { priority: 'low' }).then((r) => r.json()).then((d) => {
  const L: Place[] = [], K: Record<string, string> = { museum: 'Museum', attraction: 'Attraction', theatre: 'Theater', library: 'Library', university: 'University', college: 'College', hospital: 'Hospital', stadium: 'Stadium', park: 'Park', station: 'Station', lighthouse: 'Lighthouse', peak: 'Hill', bay: 'Water', monument: 'Monument', memorial: 'Memorial', fort: 'Fort', aerodrome: 'Airport', terminal: 'Airport terminal', place_of_worship: 'Place of worship', hotel: 'Hotel', artwork: 'Public art', townhall: 'City or town hall', courthouse: 'Courthouse' };
  app.poi = d.poi.map((p: any): Poi => ({ n: p.n, k: K[p.k.split('=')[1]] ?? p.k.split('=')[1].replace(/_/g, ' ').replace(/^./, (c: string) => c.toUpperCase()), x: p.x, z: -p.y, w: p.w })); for (const p of d.places) app.poi.push({ n: p.n, k: p.k[0].toUpperCase() + p.k.slice(1), x: p.x, z: -p.y, w: p.k === 'city' || p.k === 'town' ? 2 : 1 }); app.streets = d.streets.map((s: any) => [s[0], s[1], -s[2]]);
  const towns = new Map<string, string>(d.places.filter((p: any) => p.k === 'city' || p.k === 'town' || (CITY.labels?.area && (p.k === 'village' || p.k === 'hamlet'))).map((p: any) => [p.n, p.k === 'city' ? 'City' : p.k === 'town' ? 'Town' : 'Village']));
  for (const q of en.city.meta.hoods) L.push({ n: q.n, x: q.x, z: -q.y, rank: 20 - Math.min(9, q.a / 1.2e6), cls: 'hood', lo: 0.9, hi: 13, pad: 20, open: { kind: towns.get(q.n.replace(/, [A-Z]{2}$/, '')) ?? CITY.labels?.area ?? 'Neighborhood', area: true } });
  const names = new Set(en.city.meta.hoods.map((q) => q.n)); for (const p of d.places) { if (p.n === CITY.name) L.push({ n: CITY.name, x: p.x, z: -p.y, rank: 0, cls: 'city', lo: 13, hi: 400 }); else if (p.k === 'city' || p.k === 'town') L.push({ n: p.n, x: p.x, z: -p.y, rank: p.k === 'city' ? 4 : 8, cls: p.k === 'city' ? 'city' : 'town', lo: 3, hi: p.k === 'city' ? 90 : 46 }); else if (p.k === 'island' || p.k === 'islet') L.push({ n: p.n, x: p.x, z: -p.y, rank: 26, cls: 'isl', lo: 0.6, hi: 11 }); else if (!names.has(p.n) && (p.k !== 'square' || SQUARES?.test(p.n)) && ['suburb', 'neighbourhood', 'village', 'quarter', 'square'].includes(p.k)) L.push({ n: p.n, x: p.x, z: -p.y, rank: p.k === 'suburb' ? 24 : 34, cls: 'sub', lo: 0.6, hi: p.k === 'suburb' ? 9 : 4.2, ...(p.k !== 'square' ? { open: { kind: 'Neighborhood' } } : {}) }); }
  for (const [n, x, z, hi] of CITY.labels?.water ?? []) L.push({ n, x, z, rank: 12, cls: 'water', lo: 0.8, hi });
  const top = d.poi.filter((p: any) => p.w && /museum|attraction|stadium|university|library|monument|lighthouse|theatre|park|fort|ship|castle|terminal|zoo|aquarium|college/.test(p.k)).sort((a: any, b: any) => b.a - a.a); const seen = new Set<string>(); let i = 0; for (const p of top) { if (seen.has(p.n) || p.n.length > 34) continue; seen.add(p.n); L.push({ n: p.n, x: p.x, z: -p.y, rank: 40 + i++ * 0.01, cls: 'mark', lo: 0, hi: p.a > 60000 ? 4 : p.a > 6000 ? 2.2 : 1.1, pad: 14 }); if (i > 1400) break; }
  for (const s of d.streets) if (s[0].length < 26) L.push({ n: s[0], x: s[1], z: -s[2], rank: 70, cls: 'st', lo: 0, hi: 0.75 }); labels.set(L);
}).catch(() => {});
const names = CITY.labels?.names ? new Names(CITY.labels.names, (l) => labels.add(l)) : null; if (names) setInterval(() => { const p = en.rig.pose; if (labels.on) void names.update(performance.now(), en.mpp, p.x, p.z, p.dist); }, 500);
live.onEntity.push((e) => { if (clock.isLive) fleet.set(e); }); live.onDrop.push((id) => { if (clock.isLive) fleet.drop(id); }); live.onEnv.push((k) => { if (k === 'radar') radar(); });
fleet.glow = (t) => !!layerOfEntity(t.e)?.hi;
fleet.show = (t) => { const l = layerOfEntity(t.e); return !l || l.on || t.e.id === fleet.selected; };
void en.city.full.then(() => world.settle()); live.later = settled; if (typeof indexedDB !== 'undefined') live.keep = new Shelf(CITY.id); live.start(); void fleet.load().catch(() => {});

// -------------------------------------------------------------- the world follows the data
const S = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; const cur = { snow: 0, wet: 0, cloud: 0.3, precip: 0, snowf: 0, vis: 16000 };
const PREV: Record<string, any> = TRIES;
let typical = 0.5, day = 0, dayFor = NaN; const dayOf = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, weekday: 'short' });
let seen: number | null = null, /* looked up at once, then every two seconds: there are many thousand things to go through */ seenT = 9; let skyT = 0; function sky(dt: number) {
  const shown = clock.preview ?? (clock.season || clock.day != null ? 'clear' : null); // another season than today's comes with fair weather until some is chosen
  const w: any = { ...(shown ? {} : clock.weather() ?? {}), ...(shown ? PREV[shown] : {}) }, f: any = clock.env('forecast'), t = clock.lightTime(), k = 1 - Math.exp(-dt * 1.2); const ph = phenology(t), recent = (f?.historyDays ?? []).slice(-5).reduce((s: number, d: any) => s + (d.snowMm ?? d.snow ?? 0), 0); const depth = w.snowDepthM ?? 0, eye = en.rig.pose, fall = falling(w, shown || !clock.isLive ? null : radarRate(rain(), toLat(eye.z), toLon(eye.x))), snowing = fall.snow > 0; let snow = shown && !snowTry(shown) ? 0 : Math.max(S(0.0, 0.07, depth), snowing && (w.tempC ?? 5) < 1 ? 0.35 : 0, depth > 0 ? Math.min(0.5, recent / 80) : 0); const wet = snowing ? 0.25 : fall.rain > 0 ? Math.min(1, 0.5 + fall.rain * 0.12) : 0;
  cur.snow += (snow - cur.snow) * k; cur.wet += (wet - cur.wet) * (wet > cur.wet ? k : k * 0.15); cur.cloud += ((w.cloud ?? 0.3) - cur.cloud) * k; cur.vis += (Math.min(w.visibilityM ?? 16000, fall.sight) - cur.vis) * k; const season = leaves(clock.season, clock.day != null ? null : clock.preview, ph); lawn.value = layer('yards')?.on ? Math.max(1, fieldDay(t, clock.season)) : 0; U.uFarmDay.value = layer('farms')?.on ? fieldDay(t, clock.season) : 0;
  const s = applySky(t, { ...w, cloud: cur.cloud, visibilityM: cur.vis }, { ...season, snow: cur.snow, wet: cur.wet }, clock.moonTime()); en.night = s.night; en.soft = 1 - S(-1, 9, s.alt) - 1.5 * (1 - season.leaf) * S(6, 16, s.alt) * (1 - 0.7 * S(0.5, 1, cur.cloud)); /* below 0: the hard, clear light of a winter's day */ /* bare ground and dormant grass are pale, so the eye closes a little */ en.exposure = 1.16 - 0.1 * (1 - season.leaf) * S(8, 20, s.alt) + 0.55 * (1 - S(2, 30 - 10 * (1 - season.leaf), s.alt)) + 0.2 * S(0, -10, s.alt) + 0.3 * S(-6, 1, s.alt) * (1 - S(6, 18, s.alt)); U.uHour.value = hourIn(t); weather.rain = drops(fall.rain) * (fall.hail ? 0.55 : 1); weather.snow = flakes(fall.snow); weather.hail = fall.hail * 0.3; weather.wind = blowing(fall.wind, fall.gust, en.time); U.uBlow.value = Math.min(1, weather.wind / 24); en.exposure *= 1 - 0.16 * S(10, 45, fall.rain) * (1 - s.night); en.exposure *= 1 + (DAYLIGHT.expo - 1) * s.day; en.lift = DAYLIGHT.lift * s.day; U.uFogDen.value *= en.post.fx.haze; const lt: any = clock.env('lightning'); weather.lightning = w.wx === 'thunder' || (!shown && lt?.active) ? 1 : 0; const tide: any = clock.env('tide'); U.uTide.value += ((tide?.levelMsl ?? 0) - U.uTide.value) * k; const sea: any = clock.env('sea'); if (sea?.waveM != null && !shown) U.uWave.value = Math.min(1, U.uWave.value * 0.5 + sea.waveM * 0.2);
  // simulated traffic by the hour and day shown (live/traffic.ts), pulled toward observed road speeds when a feed provides them
  const slot = Math.floor(t / 6e5); if (slot !== dayFor) { dayFor = slot; day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dayOf.format(clock.now())); } const busy = busyAt(hourIn(t), day); typical += (busy.fill - typical) * k; U.uLean.value += (busy.lean - U.uLean.value) * k;
  cars.pace = [7.5 * busy.pace[0], 10 * busy.pace[1], 24 * busy.pace[2]]; U.uDrive.value.set((U.uDrive.value.x + dt * 7.5 * busy.pace[0]) % 60000, (U.uDrive.value.y + dt * 10 * busy.pace[1]) % 60000, (U.uDrive.value.z + dt * 24 * busy.pace[2]) % 60000); if ((seenT += dt) > 2) { seenT = 0; let obs = 0, n = 0; for (const e of live.entities.values()) if (e.kind === 'roadsegment' && typeof e.props.ratio === 'number') { obs += e.props.ratio as number; n++; } seen = n > 5 ? obs / n : null; } U.uTraffic.value = seen != null ? typical * 0.5 + (1.15 - seen) * 0.6 : typical; U.uTrafficOn.value = layer('traffic').on ? 1 : 0; U.uXray.value += (fleet.xray - U.uXray.value) * (1 - Math.exp(-dt * 4)); weather.update(dt, w);
}
en.onFrame.push((dt, now) => { clock.tick(dt); sky(dt); fleet.update(now, dt, live.skew); world.update(dt); labels.update(); app.tick(now); if ((en.city.whole || (now > 6500 && en.city.stats().tiles >= 45)) && !boot.classList.contains('out')) openUp(FLY); else if (!boot.classList.contains('out')) prog(live.connected ? 'Building the city' : 'Finding everyone', 0.5 + 0.5 * Math.min(1, en.city.stats().tiles / 70)); if (now - skyT > 1500) { skyT = now; const n = '#' + en.rig.address(); if (n !== location.hash && !app.ambient && boot.classList.contains('out')) history.replaceState(null, '', n); } });
// Dismissing the loading screen and landing the opening view are one step. When tiles are slow, the 15 s
// fallback used to drop the screen alone, leaving the camera at its pulled-back start and the welcome unshown.
function openUp(flySeconds: number) {
  boot.classList.add('out'); setTimeout(() => boot.remove(), 1400);
  if (!hash) en.rig.flyTo(OPENING, flySeconds); else if (hash.eye) en.rig.stand(hash);
  setTimeout(() => app.welcome(), hash ? 2500 : 5200);
  // a shared link to one item (?item=<id>): open its card as soon as it arrives, at the shared view when the link has one
  const item = new URLSearchParams(location.search).get('item'); visitReady(item ? 'item' : hash ? 'view' : 'front', () => ({ fps: en.fps, tier: en.tier }));
  if (item) { const t0 = Date.now(), iv = setInterval(() => { const t = live.entities.has(item) ? 'entity' : live.events.has(item) ? 'event' : null; if (t) { clearInterval(iv); app.select({ t, id: item } as any, !hash, true); } else if (Date.now() - t0 > 30000) clearInterval(iv); }, 400); }
  setTimeout(() => consentCard(document.getElementById('ui')!), 1500);
}
setTimeout(() => { if (!boot.classList.contains('out')) openUp(2.5); }, 15000);

const waters = CITY.waters ? new Waters(CITY.waters, en.city, (l) => labels.add(l)) : null; app.waters = waters;
if (waters) { en.scene.add(waters.group); void waters.load().catch(() => {}); en.onFrame.push((_dt, now) => { if (!en.city.heightData) return; const p = en.rig.pose; waters.update(now, en.mpp, p.x, p.z, p.dist); }); }
/** The river or creek under a point on the screen, and where on the ground that is. */
const waterAt = (e: MouseEvent, px: number) => { if (!waters || en.mpp > 60) return null; const ray = en.rig.ray(e.clientX, e.clientY), p = en.city.ground(ray); if (!p) return null; const mpp = (ray.origin.distanceTo(p) / en.rig.pose.dist) * en.mpp, w = waters.pick(p.x, p.z, px * mpp, mpp); return w ? { w, x: p.x, z: p.z, dist: ray.origin.distanceTo(p) } : null; };
const golf = CITY.golf ? new Golf(CITY.golf, en.city, (l) => labels.add(l), () => layer('golf')?.on !== false) : null; app.golf = golf;
if (golf) { en.scene.add(golf.group); void golf.load().catch(() => {}); en.onFrame.push((_dt, now) => { if (!en.city.heightData) return; const p = en.rig.pose; golf.update(now, en.mpp, p.x, p.z, p.dist); }); }
const districts = CITY.districts ? new Districts(CITY.districts.file, en.city, () => layer('districts')?.on === true) : null; app.districts = districts;
if (districts) { en.scene.add(districts.group); en.onFrame.push(() => { if (en.city.heightData) districts.update(en.mpp); }); }
/** Course outlines: the one pointed at, or on the card, is drawn. */
const links = CITY.golf ? new Districts(`${CITY.golf}/edges.json`, en.city, () => layer('golf')?.on !== false && en.mpp < 40, undefined, [0.98, 0.93, 0.55, 1]) : null; app.links = links;
if (links) { en.scene.add(links.group); en.onFrame.push(() => { if (en.city.heightData) links.update(en.mpp); }); }
const linksAt = (e: MouseEvent) => { if (!links || en.mpp >= 40) return null; const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)), d = p && links.at(p.x, p.z); return d ? { d, x: p.x, z: p.z } : null; };
/** The district under a point on the screen, while they are shown. */
const districtAt = (e: MouseEvent) => { if (!districts || !layer('districts')?.on) return null; const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)), d = p && districts.at(p.x, p.z); return d ? { d, x: p.x, z: p.z } : null; };
/** More outlines, such as school areas, and maps of kinds, such as zoning. */
const rgb = (c: string): [number, number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).concat(1) as [number, number, number, number];
const outlines = (CITY.outlines ?? []).map((o) => ({ o, d: o.quiet ? new Districts(o.file, en.city, () => layer(o.id)?.on === true && (en.mpp < 30 || !!layer(o.id)?.hi), patiently, rgb(o.color), rgb(o.color), () => !!layer(o.id)?.hi) : new Districts(o.file, en.city, () => layer(o.id)?.on === true, undefined, null, rgb(o.color)) })); app.outlines = outlines;
for (const { o, d } of outlines) { d.loaded = (l) => labels.add(l.flatMap((x) => (x.label ? [{ n: x.name, x: toX(x.label[1]), z: toZ(x.label[0]), rank: 30, cls: 'mark', lo: 0, hi: 7, pad: 16, off: () => layer(o.id)?.on === false }] : []))); en.scene.add(d.group); en.onFrame.push(() => { if (en.city.heightData) d.update(en.mpp); }); }
const areas = (CITY.areas ?? []).map((a) => ({ a, m: new Areas(a.id, a.file) })); let showing: Areas | null = null;
if (areas.length) en.onFrame.push((dt) => {
  const on = areas.filter(({ a }) => layer(a.id).on).map(({ m }) => m), next = on.find((m) => m !== showing) ?? on[0] ?? null; // the one switched on last
  if (on.length > 1) { for (const m of on) if (m !== next) layer(m.id).on = false; app.layersMoved(); }
  if (next !== showing) { showing?.hide(); showing = next; U.uArea.value = 0; if (next) void next.load().then(() => { if (showing !== next || !next.meta) { if (!next.meta && showing === next) showing = null; return; } next.show(); layer(next.id).key = next.meta.classes; app.layersMoved(); }); }
  const to = showing?.meta ? 0.62 : 0; U.uArea.value += (to - U.uArea.value) * Math.min(1, dt * 6); if (Math.abs(to - U.uArea.value) < 0.01) U.uArea.value = to;
});
const mapsOver = (p: { x: number; z: number }) => {
  const ls = outlines.flatMap(({ o, d }) => { const q = d.at(p.x, p.z); return q ? [{ o, q }] : []; }), k = showing?.at(p.x, p.z), a = k && areas.find(({ m }) => m === showing); return ls.length || a ? { x: p.x, z: p.z, ls, kind: a ? { a: a.a, name: k![0], asOf: showing!.meta!.asOf, rows: showing!.meta!.rows } : null } : null;
};
/** The quiet outline under a point, such as a school's grounds: it lights up under whatever else is pointed at there. */
const quiet = outlines.filter(({ o }) => o.quiet), quietAt = (e: MouseEvent) => { if (!quiet.length) return null; const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)); if (p) for (const { o, d } of quiet) { const q = d.at(p.x, p.z); if (q) return { o, q }; } return null; };
/** The name of what is pointed at, next to the pointer. */
const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true'); document.body.append(tip);
const say = (text: string, x = 0, y = 0) => { tip.hidden = !text; if (!text) return; if (tip.textContent !== text) tip.textContent = text; const w = tip.offsetWidth; tip.style.transform = `translate(${Math.max(4, Math.min(innerWidth - w - 6, x + 14))}px,${Math.max(4, y - 34)}px)`; };
for (const k of ['pointerleave', 'pointerdown'] as const) canvas.addEventListener(k, () => { say(''); if (k === 'pointerleave') for (const { d } of quiet) d.over = null; });
canvas.addEventListener('wheel', () => say(''), { passive: true });
const mapsAt = (e: MouseEvent) => { if (!showing && !outlines.some(({ o }) => layer(o.id).on)) return null; const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)); const q = p && mapsOver(p); /* a golf course in a park is the course */ return q && !q.kind && q.ls.every(({ o }) => o.quiet) && en.mpp < 40 && links?.at(p.x, p.z) ? null : q; };
export type MapHit = NonNullable<ReturnType<typeof mapsOver>>; app.mapsOver = mapsOver;
const towers = CITY.towers?.length || CITY.moreTowers ? new Towers(en, CITY.towers ?? [], () => layer('towers')?.on !== false) : null; app.towers = towers;
if (towers) {
  const name = (ts: TowerSet[]) => labels.add(ts.map((t) => ({ n: t.name, x: toX(t.lon), z: toZ(t.lat), rank: t.height >= 304 ? 14 : 40, cls: 'mark', lo: 0, hi: t.height >= 304 ? 9 : 2.2, pad: 14, open: { kind: t.kind, tower: key(t) }, off: () => layer('towers')?.on === false })));
  en.onFrame.push(() => towers.update()); name(CITY.towers ?? []);
  if (CITY.moreTowers) void fetch(CITY.moreTowers, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: { towers: TowerSet[] }) => { towers.add(d.towers); name(d.towers); }).catch(() => {});
}
if (CITY.masses) void fetch(CITY.masses, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: { asOf: string; from: string; looks: (NonNullable<Listing['looks']>[number] & { from?: string })[] }) => { en.city.known([{ looks: d.looks }]); app.shapes.push(...d.looks.map((l) => ({ ring: l.ring, from: l.from ?? d.from, asOf: d.asOf, tall: Math.max(...l.mass!.map((q) => q[1])) }))); }).catch(() => {});
if (CITY.shelters) void fetch(CITY.shelters, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: { asOf: string; from: string; lit?: string; stands?: number[][]; roofs: [number, number[], number[], (0 | 1)?, number[]?][] }) => { const looks = d.roofs.map(([h, ring, posts, lit, lie]) => ({ ring: ring.map((v) => v / 10), open: h / 10, posts, style: 6, tint: lit ? 11 : 7, lit: !!lit, lie: lie?.slice(1).map((v) => (lie[0] + v) / 10) })); en.city.known([{ looks }]); if (d.stands) { people?.market(d.stands); parked?.again(); } app.shapes.push(...looks.map((l) => ({ ring: l.ring, from: (l.lit && d.lit) || d.from, asOf: d.asOf, tall: l.open }))); }).catch(() => {});
if (CITY.listings) void fetch(CITY.listings, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: { places: Listing[] }) => { d.places = d.places.filter((p) => !isPlain(p.name)); en.city.known(d.places); for (const p of d.places) if (p.from && p.updated) app.shapes.push(...(p.looks ?? []).map((l) => ({ ring: l.ring, from: p.from!, asOf: p.updated!, look: true }))); const f = d.places.flatMap((p) => p.felled ?? []); if (f.length) en.city.clearAt(f.map(([x, z, r]) => [x, z, r, 1])); }).catch(() => {});
const vats = CITY.vats ? new Tanks(en, () => true, true) : null; app.vats = vats; if (vats) { en.onFrame.push(() => vats.update()); void fetch(CITY.vats!, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: { tanks: Tank[] }) => { vats.add(d.tanks); towers?.add(d.tanks.filter((t) => t.beacons).map((t) => ({ ...t, antenna: 0, base: t.r * 2, top: t.r * 1.4, taper: t.height / 0.3, bands: undefined, bare: true }))); en.city.clearAt(d.tanks.filter((t) => t.over !== 0).map((t) => [toX(t.lon), toZ(t.lat), t.over ?? t.r * 1.12])); }).catch(() => {}); }
const tanks = CITY.tanks ? new Tanks(en, () => layer('tanks')?.on !== false) : null; app.tanks = tanks;
if (tanks) { en.onFrame.push(() => tanks.update()); void fetch(CITY.tanks!, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: { tanks: Tank[] }) => { tanks.add(d.tanks); en.city.clearAt(d.tanks.map((t) => [toX(t.lon), toZ(t.lat), t.over ?? t.r * 1.12])); labels.add(d.tanks.filter((t) => t.name !== t.kind).map((t) => ({ n: t.name, x: toX(t.lon), z: toZ(t.lat), rank: 41, cls: 'mark', lo: 0, hi: 1.6, pad: 14, open: { kind: t.kind, tank: t.id }, off: () => layer('tanks')?.on === false }))); }).catch(() => {}); }
const signs = CITY.signs ? new Signs(en, () => layer('signs')?.on !== false, CITY.signs) : null; app.signs = signs; if (signs) en.onFrame.push(() => signs.update()); const signAt = (x: number, y: number) => signs?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? -1;
/** Tracks and highlighted power lines, at every zoom. */
let railFile: RailFile | null = null; const rails = CITY.rails ? new Network(en, () => layer('rails').on, () => !!layer('rails').hi, () => fetched<RailFile>(CITY.rails!).then((f) => { railFile = f; return { lines: railNet(f, toX, toZ), asOf: f.asOf }; })) : null; if (rails) app.rails = { net: rails, file: () => railFile };
const grid = CITY.power ? new Network(en, () => layer('power').on && !!layer('power').hi, () => true, () => power!.whole().then((f) => ({ lines: powerNet(f), asOf: f.asOf ?? '' }))) : null; app.powerNet = grid;
if (CITY.pits && en.tier !== 'mini') { const c = CITY.pits; void settled.then(() => loadPits(c)); }
if (CITY.silt) loadSilt(CITY.silt).catch(() => {});
if (CITY.canopy) { const c = CITY.canopy; void settled.then(() => loadCanopy(c, en.tier === 'mini')); }
if (CITY.glow) { const c = CITY.glow; void settled.then(() => loadGlow(c)); }
/** Numbered highways: a click on one lights all of it, whether the layer is on or not. */
let routeFile: RouteFile | null = null; const roads = CITY.highways ? new Network(en, () => layer('highways').on, () => !!layer('highways').hi, () => fetched<RouteFile>(CITY.highways!).then((f) => { routeFile = f; const lines = routeNet(f, toX, toZ); labels.add(shields(f, lines, () => !layer('highways').on)); return { lines, asOf: f.asOf }; })) : null; if (roads) { roads.quiet = true; app.roads = { net: roads, file: () => routeFile }; en.onFrame.push(() => { labels.most = layer('highways').on ? 90 : 44; }); }
for (const n of [rails, grid, roads]) if (n) en.onFrame.push(() => n.update());
const netAt = (e: MouseEvent, px: number) => { if (!rails && !grid && !roads) return null; const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)); if (!p) return null; for (const [net, kind] of [[grid, 'power'], [rails, 'rail'], [roads, 'road']] as const) { const t = net?.at(p.x, p.z, px); if (t) return { net: net!, kind, line: t.line.id, at: t.at, x: p.x, z: p.z }; } return null; };
const power = CITY.power ? new Power(en, () => layer('power')?.on !== false, CITY.power) : null; app.power = power; if (power) en.onFrame.push(() => power.update()); const powerAt = (e: MouseEvent, x: number, y: number, spare = 4) => { const hit = power?.pick(x, y, canvas.clientWidth, canvas.clientHeight, spare); if (!hit) return null; const ray = en.rig.ray(e.clientX, e.clientY), b = en.mpp < 5 ? en.city.pick(ray) : null; return b && ray.origin.distanceTo(b.point) < hit.away - 3 ? null : hit; };
const towerAt = (x: number, y: number) => towers?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? null, tankAt = (x: number, y: number) => tanks?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? vats?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? null;
if (CITY.treeLayer) en.onFrame.push(() => { en.city.showTrees = layer('trees').on; });
const heard: Sources = {};
const raceway = CITY.raceway ? new Raceway(en, CITY.raceway, () => layer('race')?.on !== false) : null; app.raceway = raceway; if (raceway) en.onFrame.push((dt) => raceway.update(dt));
/** Railroad crossings, which go by the trains. */
const crossbucks: Crossbucks | null = CITY.trains && CITY.railCrossings ? new Crossbucks(en, () => layer('signs')?.on !== false, () => trains?.out ?? null) : null; if (crossbucks) { en.onFrame.push(() => crossbucks.update()); void patiently<CrossingFile>(CITY.railCrossings!).then((d) => crossbucks.load(d)).catch(() => { crossbucks.ready = true; }); }
const cars = new Cars(en, () => layer('traffic')?.on === true && (mode() === 'sim' || !!app.outings?.open), (x, z, r) => { const l = signs?.around(x, z, r) ?? null; return !crossbucks ? l : !crossbucks.ready || (signs && !l) ? null : [...(l ?? []), ...crossbucks.around(x, z, r)]; }); en.onFrame.push(() => cars.update());
app.outings = new Outings(en, cars, (s, ms) => app.say(s, ms), () => { app.close(); app.select(null); });
const trains = CITY.trains ? new Trains(en, () => layer('trains')?.on !== false, () => clock.now()) : null; app.trains = trains;
if (trains) { en.onFrame.push(() => trains.update()); void patiently<TrainFile>(CITY.trains!).then((d) => trains.load(d)).catch(() => {}); }
const boats = CITY.boats ? new Boats(en, () => layer('boats')?.on === true, () => clock.now()) : null;
if (boats) { en.onFrame.push(() => boats.update()); void patiently<BoatFile>(CITY.boats!).then((d) => boats.load(d)).catch(() => {}); }
const herds = CITY.herds || CITY.zoo ? new Herds(en, () => layer('herds')?.on === true, () => layer('zoolife')?.on === true, () => clock.now()) : null; app.herds = herds;
if (herds) { en.onFrame.push(() => herds.update()); if (CITY.herds) void patiently<HerdFile>(CITY.herds).then((d) => herds.load(d)).catch(() => {}); }
for (const file of CITY.zoo ? [CITY.zoo].flat() : []) { const zoo = new Zoo(en, () => layer('zoolife')?.on === true, () => clock.now(), () => { if (clock.season) return { winter: 115, spring: 415, summer: 715, autumn: 1015 }[clock.season]; const d = new Date(clock.lightTime()); return (d.getMonth() + 1) * 100 + d.getDate(); }); en.onFrame.push(() => zoo.update()); void patiently<ZooFile>(file).then((d) => { zoo.load(d); herds!.load(d); }).catch(() => {}); }
const own = (d: { asOf: string; from: string }, looks: { ring: number[]; gone: 1; tall?: number; top?: number; from?: string }[]) => { en.city.known([{ looks }]); app.shapes.push(...looks.map((l) => ({ ring: l.ring, from: l.from ?? d.from, asOf: d.asOf, tall: l.tall, top: l.top }))); };
if (CITY.monuments) void patiently<MonumentsFile>(CITY.monuments).then((d) => { d.places = d.places.filter((p) => !isPlain(p.name)); own(d, new Monuments(en).load(d)); }).catch(() => {});
if (CITY.stands) { const stands = new Stands(en, (x, z, r) => { if (raceway?.group.visible && Math.hypot(raceway.mid[0] - x, raceway.mid[1] - z) < 700) return true; for (const [k, l] of world.activeVenues) { const v = l.length && world.venues.get(k); if (v && Math.hypot(toX(v.lon) - x, toZ(v.lat) - z) < r) return true; } return false; }); en.onFrame.push(() => stands.update()); void patiently<StandsFile>(CITY.stands).then((d) => { d.places = d.places.filter((p) => !isPlain(p.name)); own(d, stands.load(d)); }).catch(() => {}); }
if (CITY.rides) { const rides = new Rides(en, () => layer('rides')?.on === true, () => clock.now(), () => !!SEASON?.rides && layer('decor')?.on === true); heard.rides = rides; en.onFrame.push(() => rides.update()); void patiently<RidesFile>(CITY.rides).then((d) => { en.city.clearAt(rides.load(d)); if (d.looks?.length) en.city.known([{ looks: d.looks }]); layer('rides')!.asOf = d.asOf; }).catch(() => {}); }
if (CITY.lots && CITY.lotLines) { const l = new LotLines(en, CITY.lots, () => layer('lotlines')?.on === true, (d) => { layer('lotlines')!.asOf = d; }); en.onFrame.push(() => l.update()); }
/** Made-up people, by the hour and the season the map shows. */
const PART = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, weekday: 'short', month: 'numeric', day: 'numeric' }); let calendar = { day: 0, month: 1, date: 1, till: 0 };
const dated = () => { const t = performance.now(); if (t > calendar.till) { const at = clock.day != null ? clock.lightTime() : clock.now(), p = PART.formatToParts(at), of = (k: string) => p.find((q) => q.type === k)!.value; calendar = { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dayOf.format(at)), month: Number(of('month')), date: Number(of('day')), till: t + 1000 }; } return calendar; };
const moment = (): Now => { const d = dated(), s = clock.season as string | null; return { hour: clock.lightHour(), day: d.day, month: s ? { winter: 1, spring: 4, summer: 7, autumn: 10 }[s] ?? 4 : d.month, date: s ? 15 : d.date, light: U.uLamps.value < 0.35, temp: s ? { winter: 1, spring: 16, summer: 27, autumn: 14 }[s] ?? 15 : clock.day != null ? 13 - 14 * Math.cos(((clock.day - 20) / 365) * 6.283) : clock.weather()?.tempC ?? 12, rain: weather.rain, snow: U.uSnow.value }; };
const parked: Parked | null = CITY.stalls ? new Parked(en, () => layer('parked')?.on === true, () => clock.now(), () => moment(), (x, z) => people?.kind(x, z) ?? null, (x, z, n) => layer('people')?.on === true && people?.trades(x, z, n) === true) : null; if (parked) { parked.leaving.traffic = cars; en.onFrame.push(() => parked.update()); } if (parked && CITY.driveways) { const at = CITY.driveways.replace(/[^/]*$/, ''); void patiently<DrivewayIndex>(CITY.driveways).then((d) => parked.driveways(d, (k) => fetched<number[][]>(`${at}${k}.json`))).catch(() => {}); }
const people: People | null = CITY.people ? new People(en, () => layer('people')?.on === true, () => clock.now(), () => moment(), { play: () => layer('parkland')?.on === true, pitch: () => layer('pitches')?.on === true }, (x, z) => parked?.near(x, z) ?? null) : null;
const SHOT: Record<Heard, [string, number, number, number]> = { drive: ['drive', VOICES.drive.n, 0.6, 130], putt: ['putt', VOICES.putt.n, 0.4, 45], cup: ['cup', 3, 0.4, 45], cheer: ['bravo', VOICES.bravo.n, 0.45, 150], talk: ['words', VOICES.words.n, 0.3, 45], laugh: ['laugh', VOICES.laugh.n, 0.25, 60] };
const golfers = CITY.golf && golf ? new Golfers(en, () => layer('people')?.on === true, () => clock.now(), () => moment(), () => golf.courses, (id) => fetched<CourseFile>(`${CITY.golf}/${id}.json`), (what, x, z) => { const [clip, many, gain, reach] = SHOT[what]; app.sounds?.once(clip, many, gain, reach, x, z); }) : null; if (golfers) en.onFrame.push(() => { golfers.update(); if (golfers.count) app.sounds?.soon(Object.values(SHOT)); });
/* their places only matter from close by, so they are fetched when someone first looks from there */ if (people) { let asked = false; en.onFrame.push(() => { if (!asked && en.mpp < 0.7) { asked = true; void patiently<PeopleFile>(CITY.people!).then(async (d) => { await people.load(d); parked?.again(); layer('people')!.asOf = d.asOf; }).catch(() => {}); } people.update(); }); }
const fountains = CITY.fountains ? new Fountains(en, () => layer('fountains')?.on === true, () => { const n = moment(); return n.month * 100 + n.date; }) : null; app.fountains = fountains;
if (fountains) { en.onFrame.push(() => fountains.update()); void patiently<FountainsFile>(CITY.fountains!).then((d) => fountains.load(d)).catch(() => {}); }
if (CITY.furniture) { const small = new Furniture(en, () => layer('parkland')?.on === true); en.onFrame.push(() => small.update()); void patiently<FurnitureFile>(CITY.furniture).then((d) => { d.things = d.things.filter((r) => !isPlain(KINDS[r[0]])); small.load(d); en.city.clearAt(d.things.filter((r) => r[0] === 15).flatMap((r) => Array.from({ length: Math.ceil((r.length - 5) / 6) }, (_, i): [number, number, number, 1] => [r[5 + i * 6] / 10, r[6 + i * 6] / 10, 1.5, 1]))); /* a survey takes a slide for trees */ people?.seats(d.things); }).catch(() => {}); }
if (CITY.barriers) { const at = CITY.barriers.replace(/[^/]*$/, ''), lines = new Barriers(en, () => layer('parkland')?.on === true, (k) => fetched<number[][]>(`${at}${k}.json`)); en.onFrame.push(() => lines.update()); void patiently<BarrierIndex>(CITY.barriers).then((d) => lines.load(d)).catch(() => {}); }
if (CITY.riprap) void patiently<{ dams: Listing[] }>(CITY.riprap).then((d) => en.city.known(d.dams)).catch(() => {});
if (CITY.roadside) { const at = CITY.roadside.replace(/[^/]*$/, ''), side = new Roadside(en, () => layer('parkland')?.on === true, (k) => fetched<number[][]>(`${at}${k}.json`)); en.onFrame.push(() => side.update()); void patiently<BarrierIndex>(CITY.roadside).then((d) => { side.load(d); if (d.bare?.length) en.city.clearAt(d.bare.map(([x, z, r]) => [x, z, r, 1])); }).catch(() => {}); }
if (CITY.graves) { const at = CITY.graves.replace(/[^/]*$/, ''), graves = new Graves(en, () => layer('parkland')?.on === true, (k) => fetched<number[][]>(`${at}${k}.json`)); en.onFrame.push(() => graves.update()); void patiently<BarrierIndex>(CITY.graves).then((d) => graves.load(d)).catch(() => {}); }
if (CITY.beds) { const at = CITY.beds.replace(/[^/]*$/, ''), beds = new Beds(en, () => layer('parkland')?.on === true, (k) => fetched<number[][]>(`${at}${k}.json`)); en.onFrame.push(() => beds.update()); void patiently<BarrierIndex>(CITY.beds).then((d) => beds.load(d)).catch(() => {}); }
const parkland = CITY.parkland ? new Parkland(en, () => layer('parkland')?.on === true) : null;
if (parkland) { en.onFrame.push(() => parkland.update()); void patiently<ParklandFile>(CITY.parkland!).then((d) => { parkland.load(d); people?.playgrounds(d); if (people) parkland.sways = (id, at, seat) => people.sway(id, at, seat); en.city.known([{ looks: d.looks }]); }).catch(() => {}); }
const pitches = CITY.pitches ? new Pitches(en, () => layer('pitches')?.on === true) : null;
if (pitches) { en.onFrame.push(() => pitches.update()); void patiently<PitchFile>(CITY.pitches!).then((d) => { pitches.load(d); people?.fields(d); }).catch(() => {}); }
/** What moves and is made up at a point on the screen. For a click it has to be in sight: nothing drawn before it, such as a building or a roof. */
const moverAt = (e: MouseEvent, x: number, y: number, sure = true) => { const m = pickMover(x, y, canvas.clientWidth, canvas.clientHeight, en.rig.cam, (e as PointerEvent).pointerType === 'touch' ? 14 : 4); return m && sure && en.post.depthAt(m.u, m.v, en.rig.cam) < m.away - m.list.size[m.i] / 2 - 1.5 ? null : m; };
const herdAt = (x: number, y: number) => herds?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? -1;
const trainAt = (x: number, y: number) => trains?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? null;
const racerAt = (x: number, y: number) => raceway?.pick(x, y, canvas.clientWidth, canvas.clientHeight) ?? null;
/** The golf hole or cart path under a point on the screen, likewise. */
const golfAt = (e: MouseEvent, px: number) => { if (!golf || en.mpp > 6) return null; const ray = en.rig.ray(e.clientX, e.clientY), p = en.city.ground(ray); if (!p) return null; const dist = ray.origin.distanceTo(p), w = golf.pick(p.x, p.z, px * (dist / en.rig.pose.dist) * en.mpp); return w ? { w, x: p.x, z: p.z, dist } : null; };
// -------------------------------------------------------------- pointing at things
const at = (e: PointerEvent | MouseEvent) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; }; let hov = 0;
canvas.addEventListener('pointermove', (e) => { if (e.buttons || performance.now() - hov < 40) return; hov = performance.now(); const [x, y] = at(e); pins.over = pins.hit(x, y); if (pins.over) { canvas.classList.add('hit'); canvas.title = ''; say(''); return; } const m = world.pick(x, y), t = m ? null : fleet.pick(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight), r = m || t ? null : racerAt(x, y), tn = m || t || r ? null : trainAt(x, y), mo = m || t || r || tn ? null : moverAt(e, x, y, false), tk = m || t || r || tn ? null : tankAt(x, y), tw0 = m || t || r || tn ? null : towerAt(x, y) ?? tk, si = m || t || r || tn || tw0 ? -1 : signAt(x, y), tw = tw0 ?? (si >= 0 ? 'sign' : null), l = m || t || r || tw ? null : labels.hit(x, y, false), w = m || t || r || tw || l ? null : world.pickWay(x, y); if (towers) towers.hover = tw ?? l?.open?.tower ?? null; if (signs) signs.hover = si; if (tanks) tanks.hover = tw ?? l?.open?.tank ?? null; if (vats) vats.hover = tw; if (raceway) raceway.hover = r?.id ?? null; if (trains) trains.hover = tn; world.hover = m?.id ?? w; world.overWay = m?.id ?? w; const pl = m || t || r || tn || tw || l || w ? null : powerAt(e, x, y); if (power) power.hover = pl?.line ?? -1; const nt = m || t || r || tn || tw || l || w || pl ? null : netAt(e, 6); if (roads) roads.hover = l?.open?.road ?? (nt?.kind === 'road' ? roads.lines[nt.line].whole![0] : -1); if (rails) rails.hover = nt?.kind === 'rail' ? nt.line : -1; if (grid) grid.hover = pl?.line ?? (nt?.kind === 'power' ? nt.line : -1); const o = m || t || r || tw || l || w || pl ? null : golfAt(e, 7), c = m || t || r || tw || l || w || o || pl ? null : waterAt(e, 7); if (golf) golf.over = l?.open?.golf ?? o?.w.id ?? null; if (waters) waters.over = l?.open?.water ?? c?.w.id ?? null; const d = m || t || r || tw || l || w || o || c || pl ? null : districtAt(e); if (districts) districts.over = d?.d.id ?? null; const mp = m || t || r || tw || l || w || o || c || d ? null : mapsAt(e); const sg = t || r || tn || tw ? null : quietAt(e); for (const q of outlines) q.d.over = q.o.quiet ? (sg?.o === q.o ? sg.q.id : null) : mp?.ls.find((v) => v.o === q.o)?.q.id ?? null; const lk = m || t || r || tw ? null : linksAt(e); if (links) links.over = links.find(m?.id?.replace(/^.*:/, ''))?.id ?? lk?.d.id ?? null; fleet.hover = t?.e.id ?? null; labels.hover(l); canvas.classList.toggle('hit', !!(m || t || mo || r || tn || tw || l || w || c || o || d || lk || mp || pl || nt)); canvas.title = r ? `${r.name}, simulated` : tn ? 'Freight train, simulated' : mo ? (mo.list.what[mo.i] ? `${mo.list.what[mo.i]}, simulated` : '') : si >= 0 ? signName(signs!.sign(si)!) : tw ? (towers?.find(tw) ?? tanks?.find(tw) ?? vats?.find(tw))!.t.name : pl ? powerName(power!.file!, pl.line) : nt ? (nt.kind === 'road' ? routeName(routeFile!, roads!.lines[nt.line].whole![0]) : nt.kind === 'rail' ? railName(railFile!, nt.line) : powerName(power!.file!, nt.line)) : o ? `${o.w.name}, ${o.w.course}` : c ? c.w.name : w ? live.entities.get(w)?.label ?? '' : m ? (m.ev?.title ?? m.e?.label ?? '') : t ? t.e.label : d ? `${d.d.name}, ${d.d.sub}` : mp ? [...mp.ls.map((v) => v.q.name), mp.kind?.name].filter(Boolean).join(', ') : lk ? lk.d.name : ''; if (sg) { say(canvas.title || sg.q.name, e.clientX, e.clientY); canvas.title = ''; } else say(''); });
canvas.addEventListener('click', (e) => { if (en.rig.wasDrag) return; const [x, y] = at(e), pin = pins.hit(x, y, (e as PointerEvent).pointerType === 'touch' ? 22 : 11); if (pin) { app.pick(pin); return; } const m = world.pick(x, y); if (m) { app.select({ t: m.ev ? 'event' : 'entity', id: m.id }); return; } const t = fleet.pick(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight); if (t) { app.select({ t: 'entity', id: t.e.id }); return; } const r = racerAt(x, y); if (r) { app.racing(r); return; } const tn = trainAt(x, y); if (tn) { app.training(tn); return; } const mv = moverAt(e, x, y); if (mv) { app.moving(mv.list, mv.i); return; } const hd = herdAt(x, y); if (hd >= 0) { app.herd(hd); return; } const tw = towerAt(x, y); if (tw) { app.tower(tw); return; } const tk = tankAt(x, y); if (tk) { app.tank(tk); return; } const si = signAt(x, y); if (si >= 0) { app.sign(si); return; } const l = labels.hit(x, y, (e as PointerEvent).pointerType === 'touch'); if (l) { app.community(l.n, l.x, l.z, l.open!); return; } const w = world.pickWay(x, y, (e as PointerEvent).pointerType === 'touch'); if (w) { app.select({ t: 'entity', id: w }, false); return; } const pl = powerAt(e, x, y, (e as PointerEvent).pointerType === 'touch' ? 12 : 5); if (pl) { app.powerLine(pl); return; } const nt = netAt(e, (e as PointerEvent).pointerType === 'touch' ? 12 : 6); if (nt) { if (nt.kind === 'road') app.road(roads!.lines[nt.line].whole![0], roads!.lines[nt.line].whole!, nt.x, nt.z); else if (nt.kind === 'rail') app.rail(nt); else app.powerLine({ line: nt.line, s: power!.file!.lines[nt.line][4][nt.at], x: nt.x, z: nt.z }); return; } const ray = en.mpp < 5 ? en.rig.ray(e.clientX, e.clientY) : null, b = ray ? en.city.pick(ray) : null, f = ray ? future.pick(ray) : null; const o = golfAt(e, (e as PointerEvent).pointerType === 'touch' ? 20 : 9); if (o && (!b || o.dist <= ray!.origin.distanceTo(b.point))) { app.golfing(o.w.id, o); return; } const c = waterAt(e, (e as PointerEvent).pointerType === 'touch' ? 20 : 9); if (c && (!b || c.dist <= ray!.origin.distanceTo(b.point))) { app.water(c.w.id, c); return; } if (f && (!b || f.dist <= ray!.origin.distanceTo(b.point))) app.select({ t: 'building', name: f.m.n, x: (f.m.b[0] + f.m.b[2]) / 2, z: (f.m.b[1] + f.m.b[3]) / 2, top: f.m.b[5], base: f.m.b[4], kick: f.m.s ? 'Under construction' : 'Approved, not yet built', prov: future.credit ? `Form: ${future.credit}` : undefined, rec: { d: f.m.p } }); else if (b) app.select({ t: 'building', id: b.id, name: b.name, x: b.x, z: b.z, top: b.top, base: b.base }); else { const gp = (pitches || parkland || fountains) && en.mpp < 0.4 ? en.city.ground(en.rig.ray(e.clientX, e.clientY)) : null, jet = gp && fountains?.at(gp.x, gp.z), play = gp && parkland?.at(gp.x, gp.z), field = gp && !play && pitches?.at(gp.x, gp.z); if (jet) { app.fountain(jet); return; } if (play) { app.playground(play, gp.x, gp.z); return; } if (field) { app.pitch(pitches!.file!, field); return; } const hp = roads ? en.city.ground(en.rig.ray(e.clientX, e.clientY)) : null, hw = hp && roads!.under(hp.x, hp.z); if (hw) { app.road(hw.line.whole![0], hw.line.whole!, hp!.x, hp!.z); return; } const d = districtAt(e); const mp = d ? null : mapsAt(e), lk = d || mp ? null : linksAt(e); if (d) app.district(d.d.id, d); else if (mp) app.maps(mp); else if (lk) app.course(lk.d.id, lk); else { const q = layer('farms')?.on && en.mpp < 4 ? en.city.ground(en.rig.ray(e.clientX, e.clientY)) : null, fd = q && en.city.fieldAt(q.x, q.z); if (fd) app.field(fd.kind, fd.num, q!.x, q!.z); else { if (!app.sel) track('nothing'); app.select(null); } } } });
canvas.addEventListener('dblclick', (e) => { const p = en.city.ground(en.rig.ray(e.clientX, e.clientY)); const [x, y] = at(e), t = fleet.pick(x, y, en.rig.cam, canvas.clientWidth, canvas.clientHeight); if (t) { app.select({ t: 'entity', id: t.e.id }); app.follow(); } else if (moverAt(e, x, y)) return; else if (p && en.rig.free) en.rig.near(p.x, p.z); else if (p) en.rig.flyTo({ x: p.x, z: p.z, dist: Math.max(60, en.rig.goal.dist * 0.5) }); });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); try { sessionStorage.setItem('lb.lost', String(+(sess('lost') ?? 0) + 1)); sessionStorage.removeItem('lb.force'); } catch { /* ignore */ } setTimeout(() => location.reload(), 1200); });
const sites = CITY.sites ? new Sites(en, () => layer('sites')?.on === true, () => clock.now()) : null;
if (sites) { en.onFrame.push(() => sites.update()); void patiently<SiteFile>(CITY.sites!).then((d) => { sites.load(d); sites.each((x, z) => parked?.keepOff(x, z)); layer('sites')!.asOf = d.asOf; }).catch(() => {}); }
const ramps = CITY.airports ? new Sites(en, () => layer('airports')?.on === true, () => clock.now(), (x, z, r) => fleet.grounded(x, z, r), 'airports') : null;
if (ramps) { en.onFrame.push(() => ramps.update()); void patiently<SiteFile>(CITY.airports!).then((d) => { ramps.load(d); ramps.each((x, z) => parked?.keepOff(x, z)); layer('airports')!.asOf = d.asOf; if (d.halls?.length) en.city.heighten(d.halls.map(([r, y]) => [r.map((v) => v / 10), y])); const go = d.moves?.length ? new Pushbacks(en, () => layer('airports')?.on === true, () => clock.now(), (x, z, r) => fleet.grounded(x, z, r)) : null; if (go) { go.load(d as Moves); en.onFrame.push(() => go.update()); } if (d.bridges?.length) { const b = new Bridges(en, go ? () => go.away() : undefined); b.load(d.bridges); en.onFrame.push(() => b.update()); } }).catch(() => {}); }
const sounds = new Sounds(en, world, weather, clock, Object.assign(heard, { raceway, sites, parkland, fountains, trains, crossbucks, golfers, parks: outlines.find((o) => o.o.id === 'park-grounds')?.d })); app.sounds = sounds; en.onFrame.push(() => sounds.update());
const fleets = CITY.fleets ? new Sites(en, () => layer('fleets')?.on === true, () => clock.now(), undefined, 'fleets') : null;
if (fleets) { en.onFrame.push(() => fleets.update()); void patiently<SiteFile>(CITY.fleets!).then((d) => { fleets.load(d); fleets.each((x, z) => parked?.keepOff(x, z)); layer('fleets')!.asOf = d.asOf; }).catch(() => {}); }
if (CITY.works) { const works = new Works(en); en.onFrame.push(() => works.update()); void patiently<WorksFile>(CITY.works).then((d) => { works.load(d); en.city.clearAt(d.works.filter((w) => w[0] !== 2).flatMap(footprint)); }).catch(() => {}); }
const dumps = CITY.waste?.sites ? new Sites(en, () => layer('waste')?.on === true, () => clock.now(), undefined, 'waste') : null;
if (dumps) { en.onFrame.push(() => dumps.update()); void patiently<SiteFile>(CITY.waste!.sites!).then((d) => { dumps.load(d); dumps.each((x, z) => parked?.keepOff(x, z)); if (d.bare) { const bare = new Bare(en, () => layer('waste')?.on === true); bare.load(d.bare); en.onFrame.push(() => bare.update()); } layer('waste')!.asOf ??= d.asOf; }).catch(() => {}); }
const rounds = CITY.waste?.rounds ? new Rounds(en, CITY.waste.rounds, () => layer('waste')?.on === true, () => clock.now(), (asOf) => { layer('waste')!.asOf = asOf; }) : null; if (rounds) en.onFrame.push(() => rounds.update());
en.warm(); en.start(); (window as any).lb = { people, parked, rounds, dumps, fleets, sites, ramps, herds, e: en, U, live, fleet, cars, boats, world, app, clock, labels, weather, crossbucks, golfers };
