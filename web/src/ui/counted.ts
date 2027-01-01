/**
 * Everything the map may count, in one list: each event, what it may say, and the words it may use for it. What is not here is
 * not sent (see actions.ts), so no address or position can slip out by mistake. Names of public places, and words that were searched
 * for in vain, are sent only for a city that says so on its privacy page.
 *
 * To count something new: add it here, then call `track`, or put `data-use="control"` or `data-use="control:choice"` on the
 * button, box or slider (see usage.ts). docs/COUNTING.md explains the events to whoever reads the numbers.
 */
import { LAYERS } from '../live/layers.ts';
import { TRIES } from '../live/falling.ts';
import { EFFECTS } from '../engine/effects.ts';
import { LOOKS } from '../engine/looks.ts';
import { CITY } from '../../../shared/city.ts';
import { MOVING } from '../../../shared/model.ts';

/** What can be used, by the part of the page it is in; after a control, the choices it has. */
export const CONTROLS: Record<string, Record<string, readonly string[]>> = {
  card: { follow: [], unfollow: [], ride: [], 'go-there': [], 'based-on': [], 'on-here': [], nearby: [], boundaries: [], gallery: ['back', 'next'], close: [] },
  layers: { mode: ['normal', 'sim'], 'layer-filter': [], 'all-visuals': [], 'layers-all': [], group: [], 'group-highlight': [], 'layer-list': [], names: [], trails: [], plain: [], 'light-patterns': [], 'set-save': [], 'set-open': [], 'set-remove': [], 'get-ultra': [] },
  list: { 'list-pick': [], 'list-narrow': [], 'list-back': [] },
  kinds: { 'kind-list': [], 'kind-fit': [], 'kind-clear': [], 'kind-pick': [], 'kind-close': [] },
  places: { view: [], 'saved-view': [], 'save-view': [], 'remove-view': [], neighborhood: [], 'leave-neighborhood': [] },
  time: {
    'light-now': [], 'light-hour': ['night', 'morning', 'midday', 'evening'], 'day-now': [], 'day-of-year': ['spring', 'summer', 'autumn', 'winter'],
    moon: ['now', 'new', 'first', 'full', 'last'], season: ['now', 'spring', 'summer', 'autumn', 'winter'], weather: ['now', ...Object.keys(TRIES)],
    playback: ['now', 'minutes', 'hours', 'half-day', 'start'], 'playback-seek': [], 'playback-pause': [], 'playback-speed': ['1x', '10x', '60x'], 'playback-live': [], 'back-to-now': [],
    'past-map': [], year: [], 'years-play': [], 'year-today': [],
  },
  settings: { quality: ['auto', 'ultra', 'high', 'medium', 'low', 'mini'], reach: ['standard', 'far', 'farthest'], effect: EFFECTS.map((e) => e.id), 'effects-usual': [], 'effects-cinema': [], look: LOOKS.map((l) => l.id), 'ground-light': [], notifications: [] },
  feed: { 'feed-fold': [], 'feed-pick': [], 'feed-all': [] },
  tour: { 'tour-start': [], 'tour-back': [], 'tour-next': [], 'tour-auto': [], 'tour-end': [] },
  outing: { turn: ['left', 'right', 'ahead'], 'outing-end': [] },
  welcome: { 'welcome-start': [], 'welcome-about': [] },
  page: { details: [], sources: [], reload: [], 'radio-stop': [] },
};
const AREA = new Map(Object.entries(CONTROLS).flatMap(([area, l]) => Object.entries(l).map(([c, choices]) => [c, { area, choices }] as const)));

/** The kinds of card there are, besides the layers' own ids. Never which place it is. */
const CARDS = ['building', 'obs', 'event', 'other', 'place', 'street', 'neighborhood', 'subdivision', 'complex', 'water', 'golf', 'district', 'tower', 'race', 'train', 'water-tower', 'power-line', 'highway', 'railway', 'sign', 'sod-farm', 'farmland', 'farm-field', 'fountain', 'playground', 'sports-field', 'animals', 'grounds', 'moving', 'kind-of-place'];
const MOVERS: readonly string[] = [...MOVING];
const PANELS = ['search', 'layers', 'places', 'time', 'sources', 'settings', 'activity', 'about'];
const AREAS = [...Object.keys(CONTROLS), 'search', 'about', 'sources', 'activity', 'kind', 'feature', 'title', 'other'];

/**
 * The layers whose places may be counted by name, for a city that says so on its privacy page (`"places": true`): where anybody may go. Never homes, streets, subdivisions, schools or houses of
 * worship, and nothing about crime, health or work: which of those someone looks at says something about them.
 */
export const PUBLIC: ReadonlySet<string> = new Set(['venues', 'culture', 'featured', 'bbq', 'coffee', 'taprooms', 'basketball-courts', 'tennis-courts', 'pickleball-courts', 'volleyball-courts', 'golf', 'disc-golf', 'ball-fields', 'fields', 'skate-parks', 'bike-trails', 'themepark', 'zoo', 'memorials', 'gardens', 'complexes', 'sportsfields', 'more-play', 'art']);
/** Courts and fields lie beside schools, churches and apartments as well, so of these only the ones that a park, a playground or a sports complex names. */
const PLAY: ReadonlySet<string> = new Set(['basketball-courts', 'tennis-courts', 'pickleball-courts', 'volleyball-courts', 'ball-fields', 'fields', 'skate-parks', 'sportsfields', 'more-play']);
const OPEN = /\b(park|playground|sports complex|soccer complex|baseball complex|softball complex|tennis complex|athletic complex)\b(?! (hill|place|university)\b)/i;
const CLOSED = /school|academy|elementary|college|universit|seminary|montessori|kindergarten|early education|grade center|campus|day ?care|church|chapel|cathedral|temple|synagogue|mosque|masjid|islamic|parish|abbey|convent|monaster|shrine|lutheran|baptist|catholic|methodist|christian|presbyterian|episcopal|jewish|apartment|condo|townho|\bhomes?\b (park|owners)|\bhomes\b|\bhoa\b|homeowner|subdivision|estates|villas|residen|marked private|access unknown/i;
/** Whether the name of a place in one of the PUBLIC layers may be sent: not that of a school, a house of worship or homes, which some of them have too. */
export const nameable = (layer: string, name: string) => PUBLIC.has(layer) && name.length > 1 && name.length <= 60 && !CLOSED.test(name) && (!PLAY.has(layer) || OPEN.test(name));
const STREET = /\b(st|street|ave?|avenue|rd|road|dr|drive|ln|lane|blvd|boulevard|ct|court|cir|circle|pl|place|ter|terrace|pkwy|parkway|hwy|highway|apt|unit|suite|po box)\b/;
/** The words of a search that found nothing, or null where they look like an address, a number, a mail address, a link or a sentence. A name of a person cannot be told from that of a place, so the privacy page says that these words are kept. */
export function missed(q: string): string | null { const w = q.toLowerCase().replace(/\s+/g, ' ').trim(); return w.length < 3 || w.length > 40 || w.split(' ').length > 4 || /[\d@/\\:]|www\.|\.(com|org|net)\b/.test(w) || STREET.test(w) ? null : w; }

type Say = readonly string[] | 'yes-no' | 'count' | 'layer' | 'card' | 'tour' | 'control' | 'choice' | 'public' | 'place' | 'missed';
/** Every event and what it may say. */
export const EVENTS: Record<string, Record<string, Say>> = {
  // what a visitor does
  use: { area: AREAS, control: 'control', choice: 'choice', on: 'yes-no', card: 'card' },
  open: { panel: PANELS },
  select: { kind: 'card' },
  /** a press on the map that found nothing to show, with no card open */ nothing: {},
  move: { how: ['drag', 'turn', 'wheel', 'pinch', 'keys', 'look'] },
  search: {},
  'search-end': { result: ['picked', 'none', 'left'], kind: 'card', rank: ['first', 'second', 'third', 'lower'] },
  /** what was searched for in vain, see `missed` */ missed: { words: 'missed' },
  /** a public place whose card was opened, see PUBLIC */ popular: { layer: 'public', place: 'place' },
  link: { to: ['website', 'wikipedia', 'photo', 'source', 'featured', 'maker', 'credit', 'project', 'other'], area: AREAS, card: 'card' },
  layer: { layer: 'layer', on: 'yes-no' }, layers: { count: 'count', on: 'yes-no' },
  highlight: { layer: 'layer', on: 'yes-no' }, highlights: { count: 'count', on: 'yes-no' },
  share: { how: ['copy', 'facebook', 'nextdoor'], of: ['view', 'item', 'layers'] },
  ride: { kind: MOVERS }, outing: { mode: ['walk', 'bike', 'drive'] },
  tour: { tour: 'tour', stop: 'count' }, 'tour-end': { tour: 'tour', stop: 'count' },
  sound: { on: 'yes-no' }, freelook: {}, underground: {}, radio: {}, explore: {}, 'play-years': {}, ambient: {},
  feedback: { kind: ['bug', 'suggestion', 'data', 'other'] },
  /** one event was counted as often as it may be on one page */
  enough: { of: [] },
  // how the visit went: only for a city that says so on its privacy page, see VISITS
  ready: { seconds: ['0-3', '3-6', '6-10', '10-20', '20-plus'], quality: ['ultra', 'high', 'medium', 'low', 'mini'], arrived: ['front', 'view', 'item'] },
  first: { seconds: ['0-10', '10-30', '30-60', '60-plus'], event: [] },
  stay: { minutes: ['1', '3', '5', '10', '20', '40'] },
  speed: { fps: ['0-15', '15-30', '30-50', '50-plus'], quality: ['ultra', 'high', 'medium', 'low', 'mini'] },
  failed: { why: ['no-webgl', 'software', 'memory', 'error'] },
};
/** Not what someone did but how it went. Sent only with `"visits": true` beside Umami's settings in city.json. */
export const VISITS: ReadonlySet<string> = new Set(['ready', 'first', 'stay', 'speed', 'failed']);
EVENTS.enough.of = EVENTS.first.event = Object.keys(EVENTS);

const tours = new Set<string>();
/** The tours arrive with the page's data. */
export const countTours = (ids: string[]) => { for (const i of ids) if (/^[a-z][a-z0-9-]{0,39}$/.test(i)) tours.add(i); };

function may(s: Say, v: unknown, all: Record<string, unknown>): boolean {
  if (s === 'yes-no') return typeof v === 'boolean';
  if (s === 'count') return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1000;
  if (typeof v !== 'string') return false;
  if (s === 'layer') return LAYERS.some((l) => l.id === v);
  if (s === 'card') return CARDS.includes(v) || LAYERS.some((l) => l.id === v);
  if (s === 'public') return PUBLIC.has(v);
  if (s === 'place') return nameable(String(all.layer), v);
  if (s === 'missed') return missed(v) === v;
  if (s === 'tour') return tours.has(v);
  if (s === 'control') return AREA.has(v);
  if (s === 'choice') { const c = String(all.control); return !!AREA.get(c)?.choices.some((x) => v === `${c}-${x}`); }
  return s.includes(v);
}
/** What may be sent of this event: only what is in the list. Null when the event itself is not, or this city does not count it. */
export function allowed(name: string, data: Record<string, unknown>): Record<string, string | number | boolean> | null {
  const says = Object.hasOwn(EVENTS, name) ? EVENTS[name] : null; if (!says || (VISITS.has(name) && CITY.analytics?.umami?.visits !== true) || (name === 'popular' && CITY.analytics?.umami?.places !== true) || (name === 'missed' && CITY.analytics?.umami?.searches !== true)) return null;
  const out: Record<string, string | number | boolean> = {}; for (const [k, v] of Object.entries(data)) if (Object.hasOwn(says, k) && may(says[k], v, data)) out[k] = v as string; else if (typeof location !== 'undefined' && location.hostname === 'localhost') console.warn(`not in counted.ts: ${name} ${k}`, v); return out;
}
export const areaOf = (control: string) => AREA.get(control)?.area;

/** The word for a number: `band(7, [3, 6, 10])` is '6-10', and above the last '10-plus'. */
export const band = (v: number, at: number[]) => { const i = at.findIndex((x) => v < x); return i < 0 ? `${at[at.length - 1]}-plus` : `${i ? at[i - 1] : 0}-${at[i]}`; };
export const partOfDay = (h: number) => (h < 6 || h >= 21 ? 'night' : h < 11 ? 'morning' : h < 16 ? 'midday' : 'evening');
export const seasonOfDay = (d: number) => (d < 60 || d >= 335 ? 'winter' : d < 152 ? 'spring' : d < 244 ? 'summer' : 'autumn');
const WORDS: Record<string, string> = { 'Sod farm': 'sod-farm', Farmland: 'farmland', 'Farm field': 'farm-field', Fountain: 'fountain', Playground: 'playground', 'Sports field': 'sports-field', 'Simulated animals': 'animals', Street: 'street', Subdivision: 'subdivision', 'Apartment or condo complex': 'complex', Neighborhood: 'neighborhood' };
/** The kind of a place's card, from what it carries or the word above its name. A word that is not in the list is just 'place'. */
export function placeKind(s: Record<string, unknown> & { kind: string }): string {
  if (typeof s.mover === 'string') return s.mover;
  if (s.com) return Object.hasOwn(WORDS, s.kind) ? WORDS[s.kind] : 'neighborhood';
  for (const [k, n] of [['water', 'water'], ['golf', 'golf'], ['links', 'golf'], ['dist', 'district'], ['tower', 'tower'], ['race', 'race'], ['train', 'train'], ['tank', 'water-tower'], ['power', 'power-line'], ['road', 'highway'], ['rail', 'railway'], ['sign', 'sign'], ['outs', 'grounds']] as const) if (s[k] != null) return n;
  return Object.hasOwn(WORDS, s.kind) ? WORDS[s.kind] : 'place';
}
