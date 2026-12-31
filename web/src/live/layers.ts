import { setFrom } from './sets.ts';
import { CITY } from '../../../shared/city.ts';
import { RAILS, VOLTS } from './network.ts';
import { ROUTES } from './routes.ts';
import { decorOn } from '../engine/decor.ts';
import type { CityEvent, Entity, EntityKind, EventKind } from '../../../shared/model.ts';

/** What can be switched on and off. Anything not listed here still exists in search and the feed. */
export interface Layer { id: string; name: string; group: 'Moving' | 'Harbor & sky' | 'Streets' | 'City life' | 'Nature' | 'Play' | 'Under the city' | 'World' | /** what the city runs on */ 'Infrastructure' | 'Boundaries & stats' | /** made up for the joy of it */ 'Fun'; on: boolean; /** a baked overlay this layer shows, see overlays.ts */ overlay?: string; kinds?: EntityKind[]; events?: EventKind[]; icon: string; color: string; /** hide glyphs beyond this metres/pixel */ far: number; note?: string; /** the day of the data it is drawn from, once that has loaded */ asOf?: string; /** what its colours mean, shown under the layer while it is on */ key?: [string, string][]; /** its colours are told only while it is highlighted */ keyHi?: boolean; sources?: RegExp; notSources?: RegExp; /** marker size in pixels, 9.5 when left out */ size?: number; /** draw markers as solid discs in the layer colour, as live items are, so they stand out on the map */ filled?: boolean; /** its lines show only when pointed at or picked */ quiet?: boolean; /** only items whose props match all of these, so one topic layer can gather the same kind of thing from many sources */ where?: Record<string, RegExp>; /** the visitor picked it out: drawn larger, solid, at every zoom */ hi?: boolean; /** colours the ground, as every layer with this does, so only one of them can show at a time */ one?: boolean }
export const LAYERS: Layer[] = [
  { id: 'rail', name: 'Subway & trolleys', group: 'Moving', on: true, kinds: ['subway', 'lightrail'], icon: 'train', color: '#c9574d', far: 99 },
  { id: 'commuter', name: 'Commuter rail & Amtrak', group: 'Moving', on: true, kinds: ['commuter', 'amtrak'], icon: 'train', color: '#80276C', far: 99 },
  { id: 'bus', name: 'Buses & shuttles', group: 'Moving', on: true, kinds: ['bus', 'silverline', 'shuttle'], icon: 'bus', color: '#e0a526', far: 99 },
  { id: 'air', name: 'Aircraft', group: 'Moving', on: true, kinds: ['aircraft', 'helicopter'], icon: 'plane', color: '#7d9db5', far: 99 },
  { id: 'sea', name: 'Ferries & vessels', group: 'Moving', on: true, kinds: ['ferry', 'vessel'], icon: 'boat', color: '#2f86a6', far: 99 },
  { id: 'traffic', name: 'Ambient traffic', group: 'Moving', on: true, icon: 'car', color: '#8d8a86', far: 99, note: 'simulated' },
  { id: 'stations', name: 'Stations', group: 'Moving', on: true, kinds: ['station'], icon: 'T', color: '#3a3f45', far: 5.5 },
  { id: 'transitalerts', name: 'Transit alerts', group: 'Moving', on: true, events: ['transit-alert', 'elevator-outage'], icon: 'alert', color: '#d98a2b', far: 4 },
  { id: 'groundwater', name: 'Groundwater wells', group: 'Under the city', on: false, kinds: ['gauge'], icon: 'drop', color: '#4d86a8', far: 3, sources: /^groundwater/ },
  { id: 'buoys', name: 'Buoys, tides & currents', group: 'Harbor & sky', on: true, kinds: ['buoy', 'gauge'], icon: 'wave', color: '#3f8fa8', far: 14 },
  { id: 'marine', name: 'Notices to mariners', group: 'Harbor & sky', on: true, events: ['marine', 'port-call', 'bridge'], icon: 'anchor', color: '#4d6f8f', far: 7 },
  { id: 'sky', name: 'Sky & satellites', group: 'Harbor & sky', on: true, events: ['astronomy', 'satellite-pass', 'launch'], icon: 'star', color: '#8f86c9', far: 99 },
  { id: 'weatheralerts', name: 'Weather alerts', group: 'Harbor & sky', on: true, events: ['weather-alert', 'flood', 'lightning', 'emergency-alert'], icon: 'alert', color: '#c9574d', far: 99 },
  { id: 'clouds', name: 'Clouds', group: 'Harbor & sky', on: true, icon: 'cloud', color: '#9aa7b3', far: 99 },
  { id: 'radar', name: 'Precipitation radar', group: 'Harbor & sky', on: false, icon: 'cloud', color: '#5b93c9', far: 99 },
  { id: 'cameras', name: 'Public webcams', group: 'Harbor & sky', on: true, kinds: ['camera'], icon: 'camera', color: '#4f5a63', far: 5 },
  { id: 'roads', name: 'Closures & incidents', group: 'Streets', on: true, events: ['traffic', 'road-closure', 'snow-emergency', 'flight-delay'], icon: 'cone', color: '#d9772b', far: 6 },
  { id: 'speed', name: 'Observed road speeds', group: 'Streets', on: true, kinds: ['roadsegment', 'sign'], icon: 'car', color: '#9a9a4d', far: 99 },
  { id: 'construction', name: 'Street work & construction', group: 'Streets', on: false, events: ['construction', 'public-works'], icon: 'cone', color: '#c9a23f', far: 3.2 },
  { id: 'bikes', name: 'Bike share docks', group: 'Streets', on: true, kinds: ['bikeshare'], icon: 'bike', color: '#2f7fc1', far: 1.4 },
  { id: 'ev', name: 'EV charging & parking', group: 'Streets', on: false, kinds: ['ev', 'parking'], events: ['parking', 'street-cleaning'], icon: 'bolt', color: '#4a9a6a', far: 3.5 },
  { id: 'crashes', name: 'Past crashes', group: 'Streets', on: false, events: ['crash'], icon: 'dot', color: '#a35b4d', far: 5, note: 'historical' },
  { id: 'counters', name: 'Bike & traffic counters', group: 'Streets', on: false, kinds: ['sensor'], icon: 'dot', color: '#7f8a5d', far: 5, sources: /count/ },
  { id: 'sports', name: 'Games & matches', group: 'City life', on: true, events: ['sports'], icon: 'ball', color: '#c9574d', far: 16 },
  { id: 'stage', name: 'Concerts, theater & film', group: 'City life', on: true, events: ['concert', 'theater', 'film', 'fireworks', 'parade', 'festival'], icon: 'note', color: '#b0568f', far: 6 },
  { id: 'culture', name: 'Museums, talks & campus', group: 'City life', on: false, events: ['museum', 'lecture', 'university'], icon: 'book', color: '#6f7fb8', far: 4 },
  { id: 'community', name: 'Neighborhood events & markets', group: 'City life', on: false, events: ['community', 'market', 'demonstration', 'news', 'other'], icon: 'flag', color: '#5f9a7a', far: 4, notSources: /osm/ },
  { id: 'venues', name: 'Venues', group: 'City life', on: true, kinds: ['venue'], icon: 'venue', color: '#8a6f5a', far: 1.5 },
  { id: 'art', name: 'Public art', group: 'City life', on: false, kinds: ['art'], icon: 'art', color: '#b88a4d', far: 3 },
  { id: '311', name: '311 requests', group: 'City life', on: false, events: ['311'], icon: 'dot', color: '#4f8fb8', far: 5 },
  { id: 'dev', name: 'Development & permits', group: 'City life', on: false, events: ['development', 'permit', 'business'], icon: 'crane', color: '#b8864d', far: 5 },
  { id: 'meetings', name: 'Public meetings', group: 'City life', on: false, events: ['public-meeting'], icon: 'gavel', color: '#6d6f7a', far: 8 },
  { id: 'outages', name: 'Outages & water mains', group: 'City life', on: true, events: ['power-outage', 'water-main', 'internet-outage'], icon: 'bolt', color: '#d98a2b', far: 14 },
  { id: 'safety', name: 'Published safety reports', group: 'City life', on: false, events: ['crime-report', 'fire-report'], icon: 'dot', color: '#7a7f88', far: 30, note: 'historical' },
  { id: 'wildlife', name: 'Wildlife sightings', group: 'Nature', on: false, kinds: ['wildlife'], events: ['wildlife'], icon: 'bird', color: '#5f8f4d', far: 12 },
  { id: 'air-sensors', name: 'Weather & environment sensors', group: 'Nature', on: false, kinds: ['sensor'], events: ['water-quality', 'air-quality', 'earthquake'], icon: 'sensor', color: '#5f9a9a', far: 24, notSources: /count/ },
  { id: 'infra', name: 'Internet & radio', group: 'World', on: false, kinds: ['radio', 'satellite', 'place', 'other'], events: ['other'], icon: 'sensor', color: '#7a6fb0', far: 24, sources: /./ },
];
// a city's own layers (city.json "layers"), ahead of the engine's in matching, placed before the World group in the panel
for (const c of CITY.layers ?? []) { if (LAYERS.some((l) => l.id === c.id)) continue; const i = LAYERS.findIndex((x) => x.group === 'World'); LAYERS.splice(i < 0 ? LAYERS.length : i, 0, { id: c.id, name: c.name, group: c.group, on: c.on ?? true, kinds: c.kinds as EntityKind[], icon: c.icon, color: c.color, far: c.far ?? 6, sources: new RegExp(c.sources), size: c.size, filled: c.filled, quiet: c.quiet, where: c.where ? Object.fromEntries(Object.entries(c.where).map(([k, v]) => [k, new RegExp(v)])) : undefined }); }
/** What is drawn over the ground to read rather than to see: whose district, what zone, how much of something. */
export const LINES = 'Boundaries & stats';
if (CITY.districts) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'venues') + 1, 0, { id: 'districts', name: CITY.districts.name, group: LINES, on: false, icon: 'flag', color: '#d957a8', far: 99 });
{ const own: Layer[] = [...(CITY.outlines ?? []).map((o): Layer => ({ id: o.id, name: o.name, group: LINES, on: !!o.quiet, icon: 'flag', color: o.color, far: 99 })), ...(CITY.areas ?? []).map((a): Layer => ({ id: a.id, name: a.name, group: LINES, on: false, icon: 'flag', color: '#8a8f7a', far: 99, one: true, ...((CITY.areas?.length ?? 0) > 1 ? { note: 'one at a time' } : {}) }))]; LAYERS.splice(LAYERS.findIndex((l) => l.id === (CITY.districts ? 'districts' : 'venues')) + 1, 0, ...own); }
/** Layers drawn from a file and not from a list of things: nothing to count, list or highlight. */
if (CITY.lots && CITY.lotLines) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'venues') + 1, 0, { id: 'lotlines', name: CITY.lotLines, group: LINES, on: false, icon: 'flag', color: '#e8dfb8', far: 99, note: 'zoom in to see them; not a survey' });
export const DRAWN = new Set(['lotlines', 'trees', 'yards', 'decor', 'traffic', 'parked', 'boats', 'sites', 'airports', 'fleets', 'waste', 'herds', 'zoolife', 'rides', 'pitches', 'parkland', 'fountains', 'people', 'farms', 'trains', 'race', 'towers', 'tanks', 'signs', 'power', 'rails', 'highways', 'districts', 'clouds', 'radar', ...(CITY.outlines ?? []).map((o) => o.id), ...(CITY.areas ?? []).map((a) => a.id)]);
if (CITY.towers?.length || CITY.moreTowers) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'infra'), 0, { id: 'towers', name: 'Radio towers & masts', group: 'Infrastructure', on: true, icon: 'sensor', color: '#a5553f', far: 99 });
/** The holiday season it is today by the city's own calendar, for its lights. */
export const SEASON = (() => { const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: CITY.tz }).format(new Date()).split('-').map(Number); return decorOn(CITY.decorations, y, m, d); })();
if (SEASON) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'venues') + 1, 0, { id: 'decor', name: SEASON.name, group: 'Fun', on: true, icon: 'star', color: '#d9a03f', far: 99, note: 'simulated' });
if (CITY.treeLayer) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'wildlife'), 0, { id: 'trees', name: 'Trees', group: 'Nature', on: true, icon: 'leaf', color: '#5f8f4d', far: 99 });
if (CITY.lawns) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'wildlife'), 0, { id: 'yards', name: 'Yards and driveways', group: 'Nature', on: true, icon: 'leaf', color: '#7f9a45', far: 99, note: 'mostly assumed' });
if (CITY.farms) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'wildlife'), 0, { id: 'farms', name: 'Farm fields by season', group: 'Nature', on: true, icon: 'leaf', color: '#a8924a', far: 99, note: 'crops assumed' });
if (CITY.tanks) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'infra'), 0, { id: 'tanks', name: 'Water towers', group: 'Infrastructure', on: true, icon: 'drop', color: '#5f93b8', far: 99 });
if (CITY.power) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'infra'), 0, { id: 'power', name: 'Power lines', group: 'Infrastructure', on: true, icon: 'bolt', color: '#8a7a5c', far: 99, note: 'highlight to follow them at any zoom', key: VOLTS.map(([, c, n]) => [n, c]), keyHi: true });
if (CITY.highways) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'infra'), 0, { id: 'highways', name: 'Highways', group: 'Infrastructure', on: false, icon: 'car', color: ROUTES[0][0], far: 99, note: 'click one to light its whole length', key: ROUTES.map(([c, n]) => [n, c]) });
if (CITY.rails) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'infra'), 0, { id: 'rails', name: 'Train tracks', group: 'Infrastructure', on: false, icon: 'train', color: RAILS[0][0], far: 99, key: RAILS.map(([c, n]) => [n, c]) });
if (CITY.signs) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'roads'), 0, { id: 'signs', name: 'Traffic signals & signs', group: 'Streets', on: true, icon: 'alert', color: '#b8433c', far: 99, note: 'partly assumed' });
if (CITY.trains) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'trains', name: 'Freight trains', group: 'Moving', on: true, icon: 'train', color: '#c9742e', far: 99, note: 'simulated' });
if (CITY.boats) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'boats', name: 'Boats on lakes and rivers', group: 'Moving', on: true, icon: 'ferry', color: '#3d8a99', far: 99, note: 'simulated' });
if (CITY.pitches) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'pitches', name: 'Field lines, goals and nets', group: 'World', on: true, icon: 'ball', color: '#7f9a5a', far: 99, note: 'usual sizes, not surveyed' });
if (CITY.fountains) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'fountains', name: 'Fountains', group: 'World', on: true, icon: 'drop', color: '#5f9bb0', far: 99, note: 'jets assumed, warm months' });
if (CITY.parkland) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'parkland', name: CITY.furniture ? 'Playgrounds, shelters, docks, fences and benches' : 'Playgrounds, shelters, docks and park fences', group: 'World', on: true, icon: 'leaf', color: '#6f8a55', far: 99, note: 'places mapped, looks mostly assumed' });
if (CITY.stalls) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'parked', name: 'Parked cars', group: 'Streets', on: true, icon: 'car', color: '#7f8890', far: 99, note: 'simulated' });
if (CITY.people) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'people', name: 'People out and about', group: 'Moving', on: true, icon: 'walk', color: '#9a6f4f', far: 99, note: 'simulated' });
if (CITY.herds) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'herds', name: 'Cattle, horses and other grazing animals', group: 'Moving', on: true, icon: 'leaf', color: '#7b5a40', far: 99, note: 'simulated' });
if (CITY.rides) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'rides', name: 'Roller coasters and theme park rides', group: 'Moving', on: true, icon: 'star', color: '#a8503e', far: 99, note: 'simulated' });
if (CITY.zoo) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'zoolife', name: 'Zoo animals, fences and rides', group: 'Moving', on: true, icon: 'leaf', color: '#8a6a3a', far: 99, note: 'simulated' });
if (CITY.sites) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'sites', name: 'Crews and machines at building sites', group: 'Moving', on: true, icon: 'crane', color: '#b8864d', far: 99, note: 'simulated' });
if (CITY.airports) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'airports', name: 'Parked planes and ramp crews', group: 'Moving', on: true, icon: 'plane', color: '#5f7f9a', far: 99, note: 'simulated' });
if (CITY.waste) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'infra'), 0, { id: 'waste', name: 'Garbage trucks and dump crews', group: 'Moving', on: true, icon: 'bin', color: '#6f7f4a', far: 99, note: 'simulated; trucks go round from 6 am to 8 pm' });
if (CITY.fleets) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'fleets', name: 'Service vehicles at their stations', group: 'Moving', on: true, icon: 'car', color: '#8a5f4a', far: 99, note: 'simulated' });
if (CITY.raceway) LAYERS.splice(LAYERS.findIndex((l) => l.id === 'traffic') + 1, 0, { id: 'race', name: `Race cars at ${CITY.raceway.name}`, group: 'Moving', on: true, icon: 'car', color: '#c8372d', far: 99, note: 'simulated' });
// a city may call a layer by its own name: city.json text.layers, by layer id
for (const l of LAYERS) { const n = CITY.text?.layers?.[l.id]; if (n) l.name = n; }
const eMap = new Map<string, Layer[]>(), vMap = new Map<string, Layer[]>();
const own = new Set((CITY.layers ?? []).map((c) => c.id));
for (const l of [...LAYERS.filter((x) => own.has(x.id)), ...LAYERS.filter((x) => !own.has(x.id))]) { for (const k of l.kinds ?? []) eMap.set(k, [...(eMap.get(k) ?? []), l]); for (const k of l.events ?? []) vMap.set(k, [...(vMap.get(k) ?? []), l]); }
const fits = (l: Layer, props: Record<string, unknown> | undefined) => !l.where || Object.entries(l.where).every(([k, re]) => re.test(String(props?.[k] ?? '')));
// a place that names its own layer is never filed under the catch-all: this page is older than that layer
const find = (ls: Layer[] | undefined, src: string, props?: Record<string, unknown>) => ls?.find((l) => !(l.id === 'infra' && typeof props?.layer === 'string') && (!l.sources || l.sources.test(src)) && (!l.notSources || !l.notSources.test(src)) && fits(l, props));
/** The answer is kept with the item's props, which are replaced and never edited when it changes: thousands of items ask again at every redraw of the markers. */
const chosen = new WeakMap<object, { ls: Layer[] | undefined; src: string; l: Layer | undefined }>();
const choose = (ls: Layer[] | undefined, src: string, props?: Record<string, unknown>) => { if (!props) return find(ls, src); let c = chosen.get(props); if (!c || c.ls !== ls || c.src !== src) chosen.set(props, (c = { ls, src, l: find(ls, src, props) })); return c.l; };
/** An item that repeats one from another source names it in props.same; it stays hidden while that item is on the map. */
let present: (id: string) => boolean = () => false;
export const setPresence = (f: (id: string) => boolean) => { present = f; };
const dup = (p: any) => typeof p?.same === 'string' && present(p.same);
/** The layer an item belongs to, even while it is hidden as a repeat of another. */
export const homeLayer = (e: Entity) => choose(eMap.get(e.kind), e.source, e.props);
export const layerOfEntity = (e: Entity) => dup(e.props) ? undefined : choose(eMap.get(e.kind), e.source, e.props);
export const layerOfEvent = (e: CityEvent) => dup(e.props) ? undefined : choose(vMap.get(e.kind), e.source, e.props);
const KEY = 'lb.layers';
/** the city's starting choice, then the visitor's own */
export const cityOn = (l: Layer) => { const o = CITY.layersOn; if (o === 'all') l.on = true; else if (o && l.id in o) l.on = !!o[l.id]; };
for (const l of LAYERS) cityOn(l);
try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const l of LAYERS) if (l.id in s) l.on = !!s[l.id]; } catch { /* private mode */ }
for (const l of LAYERS) if (CITY.layersOffAtStart?.includes(l.id)) l.on = false;
/** The order of the panel: by the alphabet, whatever the case, and numbers by their size. */
export const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
export const layer = (id: string) => LAYERS.find((l) => l.id === id)!;
/**
 * Two ways to see the city. "Sim" has all the made-up life in it: people, driving and parked cars as models, crews, boats, freight trains. "Normal" leaves
 * that out, as working it out for every picture is most of what the map asks of a phone; the street traffic is then the one painted on the roads.
 * What is live is the same in both. A phone starts in normal, everything else in sim, and each way keeps its own choice of these layers.
 */
export type Mode = 'normal' | 'sim';
/** Not among them: the coasters and the zoo, which are buildings and fences as much as rides and animals, and only cost something beside them. */
const STAY = new Set(['traffic', 'rides', 'zoolife']);
export const simulated = (ls: readonly Layer[] = LAYERS) => ls.filter((l) => /^simulated/.test(l.note ?? '') && (l.group === 'Moving' || l.id === 'parked') && !STAY.has(l.id));
const MODE = 'lb.mode', PLAIN = 'lb.layers.normal'; let way: Mode = 'sim';
const kept = (k: string): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(k) ?? '{}') ?? {}; } catch { return {}; } };
export const mode = () => way;
/** Whether there is a choice: a city without made-up life has only one way to be seen. */
export const twoModes = () => simulated().length > 0;
/** The made-up layers as the visitor last had them in this way of seeing; by themselves none in normal, and the city's own choice in sim. */
function dress() { const s = kept(way === 'normal' ? PLAIN : KEY); for (const l of simulated()) { if (way === 'normal') l.on = false; else { l.on = true; cityOn(l); } if (l.id in s) l.on = !!s[l.id]; } }
export function setMode(m: Mode) { if (m === way) return; saveLayers(); way = m; try { localStorage.setItem(MODE, m); } catch { /* ignore */ } dress(); saveLayers(); }
/** The way to start: the visitor's own, or by the kind of screen. */
export const firstMode = (saved: string | null, phone: boolean): Mode => (saved === 'normal' || saved === 'sim' ? saved : phone ? 'normal' : 'sim');
/** A layer that arrives after start (a baked overlay): placed before the last group, with the choice the visitor saved for it. */
/** A link with a set of layers in it says what is on for this visit, over what this browser remembers. */
const LINK = typeof location === 'undefined' ? null : setFrom(location.search);
function fromLink(l: Layer) { if (LINK) { l.on = LINK.on.includes(l.id); l.hi = LINK.hi.includes(l.id); } }
export function addLayer(l: Layer) { if (LAYERS.some((x) => x.id === l.id)) return; cityOn(l); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); if (l.id in s) l.on = !!s[l.id]; } catch { /* private mode */ } fromLink(l); const i = LAYERS.findIndex((x) => x.group === 'World'); LAYERS.splice(i < 0 ? LAYERS.length : i, 0, l); }
/** Which sections of the panel are open: all but those a visitor closed, or, in a city that starts them closed, only those they opened.
 * `kept` is what was stored, under a name of its own for each of the two. */
export const sections = (folded = !!CITY.layersFolded) => ({ name: folded ? 'layersOpen' : 'layersShut', open: (kept: string[], g: string) => kept.includes(g) === folded, keep: (kept: string[], g: string, open: boolean) => (open === folded ? [...new Set([...kept, g])] : kept.filter((x) => x !== g)) });
const HI = 'lb.highlight';
try { const s: string[] = JSON.parse(localStorage.getItem(HI) ?? '[]'); for (const l of LAYERS) if (s.includes(l.id)) l.hi = true; } catch { /* private mode */ }
{ let saved: string | null = null; try { saved = localStorage.getItem(MODE); } catch { /* private mode */ } way = firstMode(saved, typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches); if (!twoModes()) way = 'sim'; if (way === 'normal') dress(); }
for (const l of LAYERS) fromLink(l);
/* a link that shows made-up life is seen as it was sent */ if (LINK && simulated().some((l) => l.on)) way = 'sim';
export const saveHighlights = () => { try { localStorage.setItem(HI, JSON.stringify(LAYERS.filter((l) => l.hi).map((l) => l.id))); } catch { /* ignore */ } };
export const saveLayers = () => { try { const now = Object.fromEntries(LAYERS.map((l) => [l.id, l.on])); if (way === 'normal') { const sims = simulated(), was = kept(KEY); localStorage.setItem(PLAIN, JSON.stringify(Object.fromEntries(sims.map((l) => [l.id, l.on])))); for (const l of sims) if (l.id in was) now[l.id] = was[l.id]; else delete now[l.id]; } localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* ignore */ } };
/** Drawn overlays, the weather and the simulated street cars have nothing to single out. Moving things glow; markers grow. */
const QUIET = new Set((CITY.outlines ?? []).filter((o) => o.quiet).map((o) => o.id));
export const canHighlight = (l: Layer) => !l.overlay && (!DRAWN.has(l.id) || QUIET.has(l.id) || l.id === 'power' || l.id === 'rails' || l.id === 'highways');
/** Is everything on that can be? Of the layers that show one at a time, one is all there can be. */
const allOn = (ls: Layer[]) => ls.length > 0 && ls.every((l) => l.on || l.one) && (!ls.some((l) => l.one) || ls.some((l) => l.one && l.on));
/** All of these on, or all off. Of those that show one at a time, the one showing stays, or the first comes on. */
export const switchAll = (ls: readonly Layer[], to: boolean) => { const one = to ? ls.find((l) => l.one && l.on) ?? ls.find((l) => l.one) : null; for (const l of ls) l.on = to && (!l.one || l === one); };
/** What a category's own buttons should say: is everything on, is everything that can be highlighted highlighted and showing? */
export const groupState = (ls: Layer[]) => { const hi = ls.filter(canHighlight); return { on: ls.filter((l) => l.on).length, all: allOn(ls), can: hi.length > 0, hi: hi.length > 0 && hi.every((l) => l.hi && l.on) }; };
/** What is there to be looked at and not to be looked up: the green, the animals, all that moves and shines. No boundaries, no markers of places, and not the clouds and the radar, which cover the view. */
const SCENE = new Set(['trees', 'yards', 'farms', 'decor', 'traffic', 'parked', 'boats', 'trains', 'sites', 'airports', 'fleets', 'waste', 'herds', 'zoolife', 'rides', 'race', 'pitches', 'parkland', 'fountains', 'people', 'towers', 'tanks', 'power', 'signs', 'rail', 'commuter', 'bus', 'air', 'sea']);
export const scenery = (ls: readonly Layer[]) => ls.filter((l) => SCENE.has(l.id));
/** Everything in a category on; or, when it all is, everything off. */
export const switchGroup = (ls: Layer[]) => switchAll(ls, !allOn(ls));
/** Everything in a category highlighted, which also shows it; or, when it all is, none of it (the layers stay on). */
export const highlightGroup = (ls: Layer[]) => { const to = !groupState(ls).hi; for (const l of ls) if (canHighlight(l)) { l.hi = to; if (to) l.on = true; } };
/** The layers a filter finds: every word typed must start a word of the layer's name, its note or its group's name. */
export function findLayers(ls: Layer[], q: string, groupName: (g: string) => string = (g) => g): Layer[] {
  const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'\u2019]/g, ''), want = plain(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!want.length) return ls;
  return ls.filter((l) => { const have = plain(`${l.name} ${l.note ?? ''} ${groupName(l.group)}`).split(/[^\p{L}\p{N}]+/u); return want.every((w) => have.some((x) => x.startsWith(w))); });
}
