import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { updatedAt } from '../culture/_updated.ts';

/**
 * Public hunting and fishing land on both sides of the state line, gathered into one "Hunting & fishing" layer.
 *
 * Missouri Department of Conservation (gisblue.mdc.mo.gov, ArcGIS; "designated for display to the public", no warranty):
 *   conservation areas, Missouri Recreational Access Program tracts (private land open to the public), shooting ranges, boat
 *   ramps and fishing docks.
 * Kansas Department of Wildlife and Parks (services1.arcgis.com, the layers of its 2026-2027 hunting atlas): state wildlife
 *   areas, Corps of Engineers land it manages, Walk-In Hunting Access tracts (private land leased for public hunting) and public
 *   dove fields.
 *
 * Areas are drawn as one marker at the middle of the area. Seasons and rules change every year and differ by area, so each card
 * links to the agency's own page for the area instead of repeating them. Kansas publishes the day each layer was last edited, shown as
 * "Last updated"; Missouri does not, and its cards say so. Polled daily; one source down keeps the others.
 */
const DAY = 86400e3, B = CITY.bounds;
const MDC = 'https://gisblue.mdc.mo.gov/arcgis/rest/services/Discover_Nature';
const KDWP = 'https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services';
const KS_AREAS = 'https://ksoutdoors.gov/KDWP-Info/Locations/Wildlife-Areas', KS_ATLAS = 'https://ksoutdoors.gov/KDWP-Info/Locations/Hunting-Fishing-Atlas/Hunting-Atlas';

type Attr = Record<string, any>;
type Out = { id: string; label: string; type: string; agency: 'MDC' | 'KDWP'; props: Record<string, unknown> };
type Layer = { key: string; url: string; make: (a: Attr) => Out | null };

const acres = (n: unknown) => (Number(n) > 0 ? `${Math.round(Number(n)).toLocaleString('en-US')} acres` : undefined);
const href = (s: unknown) => /href="(https:[^"]+)"/.exec(String(s ?? ''))?.[1];

export const LAYERS: Layer[] = [
  { key: 'mdc-area', url: `${MDC}/MDC_Administrative_Areas/MapServer/4`, make: (a) => ({ id: `mdc-area:${a.Area_ID}`, label: a.OFF_Name || a.Area_Name, type: 'Conservation area', agency: 'MDC', props: { size: acres(a.Acreage), county: a.County && `${a.County} County, MO`, url: a.Sum_Link, rules: a.Reg_Link } }) },
  { key: 'mdc-mrap', url: `${MDC}/MDC_Administrative_Areas/MapServer/1`, make: (a) => ({ id: `mdc-mrap:${a.OBJECTID}`, label: a.Area_Name, type: 'Recreational access land (private, open to the public)', agency: 'MDC', props: { size: acres(a.Acres), access: a.Access_Typ, county: a.County && `${a.County} County, MO`, url: a.Map_Link } }) },
  { key: 'mdc-range', url: `${MDC}/Area_Feature_Layers/MapServer/25`, make: (a) => ({ id: `mdc-range:${a.Range_ID ?? a.OBJECTID}`, label: `${a.Range_Complex_Name ?? 'MDC'} shooting range`, type: 'Shooting range', agency: 'MDC', props: { range: a.Range_Name, staffed: a.Type_Of_Complex, hours: a.Business_Hours, accessible: a.ADA, url: a.Area_ID ? `https://mdc.mo.gov/conservation-area/a${a.Area_ID}` : undefined } }) },
  { key: 'mdc-ramp', url: `${MDC}/Area_Feature_Layers/MapServer/17`, make: (a) => ({ id: `mdc-ramp:${a.OBJECTID}`, label: `Boat ramp, ${a.Area_Name}`, type: 'Boat ramp', agency: 'MDC', props: { accessible: a.ADA, url: a.Area_ID ? `https://mdc.mo.gov/conservation-area/a${a.Area_ID}` : undefined } }) },
  { key: 'mdc-dock', url: `${MDC}/Area_Feature_Layers/MapServer/19`, make: (a) => ({ id: `mdc-dock:${a.OBJECTID}`, label: `Fishing dock, ${a.Area_Name}`, type: 'Fishing dock', agency: 'MDC', props: { accessible: a.ADA, url: a.Area_ID ? `https://mdc.mo.gov/conservation-area/a${a.Area_ID}` : undefined } }) },
  { key: 'kdwp-area', url: `${KDWP}/KDWPT_Wildlife_Areas_view/FeatureServer/0`, make: (a) => ({ id: `kdwp-area:${a.OBJECTID_1 ?? a.FID}`, label: a.Label_Name || a.NAME, type: a.MGT_UNIT || 'Wildlife area', agency: 'KDWP', props: { hunting: a.Hunt_Acc === 'Yes' ? 'Open to hunting' : undefined, checkIn: /yes/i.test(String(a.e_checkin)) ? 'Electronic check-in required' : undefined, url: href(a.Hyperlink) ?? KS_AREAS } }) },
  { key: 'kdwp-usace', url: `${KDWP}/usacewa3_(2)_view/FeatureServer/0`, make: (a) => ({ id: `kdwp-usace:${a.OBJECTID ?? a.FID}`, label: `${a.NWK_LAKENA}: ${a.AREA}`, type: 'Corps of Engineers land managed by KDWP', agency: 'KDWP', props: { rules: a.REGULATION, url: KS_AREAS } }) },
  { key: 'kdwp-wiha', url: `${KDWP}/24_25_7_29/FeatureServer/0`, make: (a) => ({ id: `kdwp-wiha:${a.AREAID ?? a.FID}`, label: `Walk-In Hunting Access, ${a.COUNTY} County`, type: 'Walk-In Hunting Access (private land leased for public hunting)', agency: 'KDWP', props: { size: acres(a.ACRES), archeryOnly: a.ISARCHER_1 === 'Yes' ? 'Archery only' : undefined, url: KS_ATLAS } }) },
  { key: 'kdwp-dove', url: `${KDWP}/Public_Land_Dove_Field_Database_view/FeatureServer/0`, make: (a) => /yes/i.test(String(a.Active)) ? { id: `kdwp-dove:${a.OBJECTID}`, label: `Dove field, ${a.Wildlife_Area}`, type: 'Public dove field', agency: 'KDWP', props: { crop: a.CropType, expected: a.Expected_Success, size: acres(a.Acres), url: KS_AREAS } } : null },
];

/** The middle of an area: the area-weighted centroid of its largest ring, or the point itself. */
export function middle(g: any): [number, number] | null {
  if (g && Number.isFinite(g.x) && Number.isFinite(g.y)) return [g.y, g.x];
  const rings: number[][][] = g?.rings ?? []; let best: [number, number] | null = null, top = 0;
  for (const r of rings) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f; }
    if (Math.abs(a) > top && a !== 0) { top = Math.abs(a); best = [cy / (3 * a), cx / (3 * a)]; }
  }
  return best;
}

export function toEntities(key: string, features: any[], make: Layer['make'], t: number, edited?: number): Entity[] {
  const out: Entity[] = [];
  for (const f of features) {
    const o = make(f.attributes ?? {}), at = middle(f.geometry); if (!o || !o.label || !at || !inBounds(at[0], at[1])) continue;
    const props = Object.fromEntries(Object.entries({ type: o.type, ...o.props, from: o.agency === 'MDC' ? 'Missouri Department of Conservation' : 'Kansas Department of Wildlife and Parks', lastUpdated: updatedAt(edited) ?? 'Not given by the agency' }).filter(([, v]) => v != null && v !== ''));
    out.push({ id: `kc-outdoors:${o.id}`, kind: 'place', source: 'kc-outdoors', basis: 'observed', label: String(o.label), lat: Math.round(at[0] * 1e5) / 1e5, lon: Math.round(at[1] * 1e5) / 1e5, t, props: { ...props, layer: key } });
  }
  return out;
}

export default defineAdapter({
  id: 'kc-outdoors',
  version: 2, // 2: last updated
  intervalMs: DAY,
  staleAfterMs: 7 * DAY,
  async poll(ctx) {
    const q = new URLSearchParams({ where: '1=1', geometry: `${B.west},${B.south},${B.east},${B.north}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', outSR: '4326', resultRecordCount: '500', f: 'json' });
    const out: Entity[] = [], failed: string[] = [], now = Date.now();
    for (const l of LAYERS) {
      try { const d = await ctx.json<any>(`${l.url}/query?${q}`, { timeoutMs: 40000 }); if (d?.error) throw new Error(d.error.message); const edited = l.url.startsWith(KDWP) ? await ctx.json<any>(`${l.url}?f=json`, { timeoutMs: 20000 }).then((m) => Number(m?.editingInfo?.dataLastEditDate) || undefined, () => undefined) : undefined; out.push(...toEntities(l.key, d.features ?? [], l.make, now, edited)); }
      catch { failed.push(l.key); }
    }
    if (!out.length) throw new Error(`no layer answered (${failed.join(', ')})`);
    ctx.setEntities(out);
    ctx.env('outdoors', { shown: out.length, failed: failed.length ? failed : undefined }, now);
  },
});
