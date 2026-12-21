/** Kansas City venues for matching event locations. Each point was looked up by name in OpenStreetMap (© OpenStreetMap contributors,
 *  ODbL) on 2026-12-21 (way or relation centre preferred over a node). Capacities are left unknown rather than guessed.
 *  Columns: key, name, kind, lat, lon, name aliases ("|"-separated, lower case), city. */
type Row = [string, string, string, number, number, string, string];
const ROWS: Row[] = [
  ['t-mobile-center', 'T-Mobile Center', 'arena', 39.09728, -94.57995, 't mobile center|tmobile center|sprint center', 'kansas city'],
  ['arrowhead', 'GEHA Field at Arrowhead Stadium', 'stadium', 39.04893, -94.48403, 'arrowhead|geha field', 'kansas city'],
  ['kauffman-stadium', 'Kauffman Stadium', 'stadium', 39.05150, -94.48050, 'kauffman stadium', 'kansas city'],
  ['cpkc-stadium', 'CPKC Stadium', 'stadium', 39.11936, -94.56661, 'cpkc stadium', 'kansas city'],
  ['childrens-mercy-park', "Children's Mercy Park", 'stadium', 39.12164, -94.82325, 'childrens mercy park|sporting park', 'kansas city'],
  ['cable-dahmer', 'Cable Dahmer Arena', 'arena', 39.03986, -94.35779, 'cable dahmer arena|silverstein eye centers arena', 'independence'],
  ['kansas-speedway', 'Kansas Speedway', 'stadium', 39.11570, -94.83037, 'kansas speedway', 'kansas city'],
  ['hollywood-casino', 'Hollywood Casino at Kansas Speedway', 'casino', 39.11187, -94.82763, 'hollywood casino', 'kansas city'],
  ['convention-center', 'Kansas City Convention Center', 'convention center', 39.09631, -94.58645, 'kansas city convention center|bartle hall', 'kansas city'],
  ['municipal-auditorium', 'Municipal Auditorium', 'hall', 39.09803, -94.58639, 'municipal auditorium|music hall kansas city', 'kansas city'],
  ['op-convention-center', 'Overland Park Convention Center', 'convention center', 38.92853, -94.65524, 'overland park convention center', 'overland park'],
  ['starlight', 'Starlight Theatre', 'theater', 39.00757, -94.53280, 'starlight theatre|starlight theater', 'kansas city'],
  ['midland', 'The Midland', 'theater', 39.09889, -94.58372, 'midland theatre|the midland|arvest bank theatre', 'kansas city'],
  ['uptown', 'Uptown Theater', 'theater', 39.06091, -94.59106, 'uptown theater|uptown theatre', 'kansas city'],
  ['truman', 'The Truman', 'music club', 39.09518, -94.57615, 'the truman', 'kansas city'],
  ['recordbar', 'recordBar', 'music club', 39.09502, -94.58154, 'recordbar', 'kansas city'],
  ['grinders', 'Grinders', 'music club', 39.09149, -94.57813, 'grinders', 'kansas city'],
  ['power-light', 'Power & Light District', 'district', 39.09808, -94.58218, 'power and light district|power light district|kc live', 'kansas city'],
  ['union-station', 'Union Station', 'hall', 39.08469, -94.58405, 'union station kansas city|union station', 'kansas city'],
  ['crown-center', 'Crown Center', 'district', 39.08341, -94.58192, 'crown center', 'kansas city'],
  ['wwi-museum', 'National WWI Museum and Memorial', 'museum', 39.08068, -94.58608, 'national wwi museum|wwi museum|liberty memorial', 'kansas city'],
  ['nelson-atkins', 'Nelson-Atkins Museum of Art', 'museum', 39.04434, -94.58067, 'nelson atkins|nelson-atkins', 'kansas city'],
  ['plaza', 'Country Club Plaza', 'district', 39.04174, -94.59221, 'country club plaza|the plaza', 'kansas city'],
  ['westport', 'Westport', 'district', 39.05398, -94.59107, 'westport', 'kansas city'],
  ['kc-zoo', 'Kansas City Zoo & Aquarium', 'zoo', 39.00320, -94.52521, 'kansas city zoo|kc zoo', 'kansas city'],
  ['swope-park', 'Swope Park', 'park', 38.99828, -94.52182, 'swope park', 'kansas city'],
  ['corinth-square', 'Corinth Square', 'district', 38.97988, -94.63236, 'corinth square', 'prairie village'],
];
export interface Venue { key: string; name: string; kind: string; lat: number; lon: number; aliases: string[]; city: string }
export const VENUES: Venue[] = ROWS.map(([key, name, kind, lat, lon, a, city]) => ({ key, name, kind, lat, lon, aliases: a.split('|').filter(Boolean), city }));
export const venue = (key: string) => VENUES.find((v) => v.key === key);

const norm = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, ' ').replace(/&amp;|&/g, ' and ').replace(/&#?\w+;|['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Districts and parks lose to buildings when both are named ("The Midland, Power & Light District"). */
const AREA = new Set(['district', 'park']);

/** Match a location line (not a description) to a known venue. No match: undefined; never guesses. */
export function matchVenue(text: string | undefined | null, _city?: string): Venue | undefined {
  if (!text) return undefined;
  const t = ` ${norm(String(text))} `; let best: Venue | undefined, score = 0;
  for (const v of VENUES) for (const a of v.aliases) if (t.includes(` ${norm(a)} `)) { const s = a.length + (AREA.has(v.kind) ? 0 : 100); if (s > score) { score = s; best = v; } }
  return best;
}
