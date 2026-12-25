import { CITY } from '../../../shared/city.ts';
/**
 * What the public record says about a building. A city may bake these beside its tiles: /city/r/meta.json, and one
 * /city/r/<tx>_<ty>.json for each building tile, holding the records ("p") and, for each building in the tile's own
 * order, which record is its own ("b", -1 for none). A city without r/meta.json simply has no records.
 * Records are usually kept by lot, so every building on a lot shares one. What a record may hold is the city's choice,
 * made where it is baked; the card shows whatever is there.
 */
export interface BuildingRecord {
  /** address */ a?: string; /** year built */ y?: number; /** the year is a round guess */ c?: 1; /** year remodelled */ m?: number;
  /** use */ u?: string; /** building type */ t?: string; /** floors */ f?: number; /** homes */ n?: number; /** gross floor area, sq ft */ s?: number;
  /** bedrooms, bathrooms, half bathrooms */ r?: [number, number, number]; /** outside walls */ w?: string; /** heating */ q?: string;
  /** owner of record */ o?: string; /** assessed value, land, building, in dollars */ v?: [number, number, number]; /** tax for the year */ x?: number;
  /** appraised (market) value in dollars, where the assessed value is a share of it */ mv?: number; /** the tax for the year as worked out where the records were baked, when the source has no bill: shown as an estimate */ est?: number; /** how many lots stacked on one another the values add up */ lots?: number; /** the tax district it is in, one of the city's districts.ts */ td?: string;
  /** energy: year, kind, site kBtu/sq ft, tonnes CO2e, Energy Star score */ e?: [number | null, string | null, number | null, number | null, number | null];
  /** landmark: name, status, year designated, report */ l?: [string, string, number | null, string | null];
  /** historic inventory: name, year, style, architect or builder, inventory id, designation */ h?: [string | null, number | null, string | null, string | null, string, string | null];
  /** development project: name, status, link, homes, sq ft, year approved */ d?: [string, string, string | null, number | null, number | null, number | null];
  /** a structure here that Wikipedia knows: Wikidata id, name, has an article, has a picture */ wk?: [string, string, number, number];
}
export interface RecordsMeta { v: string; built?: string; by?: string; /** the assessment year */ year?: number; sources?: Record<string, string>; links?: { h?: string; /** where a tax bill can be looked up, when the record has none: words, address */ tax?: [string, string] }; /** the version of the tiles these were matched to; on any other they are not shown */ tiles?: string; /** the day the source was last edited */ updated?: string }
interface TileRecords { p: BuildingRecord[]; b: number[] }

/** where they are: beside the tiles, or in a folder among the city's static files (city.json "records") */
const BASE = CITY.records ?? '/city/r';
let meta: Promise<RecordsMeta | null> | undefined;
const tiles = new Map<string, Promise<TileRecords | null>>();
const json = async <T>(url: string): Promise<T | null> => { try { const r = await fetch(url); return r.ok ? ((await r.json()) as T) : null; } catch { return null; } };

/** The record of a picked building (its id is "<tile key>:<index>"), or null when there is none. */
export async function recordOf(id: string, version?: string): Promise<{ rec: BuildingRecord; meta: RecordsMeta } | null> {
  const m = /(-?\d+_-?\d+):(\d+)$/.exec(id); if (!m) return null;
  const info = await (meta ??= json<RecordsMeta>(`${BASE}/meta.json`)); if (!info || (info.tiles && version && info.tiles !== version)) return null;
  let t = tiles.get(m[1]); if (!t) { if (tiles.size > 24) tiles.delete(tiles.keys().next().value!); tiles.set(m[1], (t = json<TileRecords>(`${BASE}/${m[1]}.json?v=${info.v}`))); }
  const d = await t, i = d?.b[+m[2]] ?? -1, rec = i >= 0 ? d!.p[i] : undefined;
  return rec ? { rec, meta: info } : null;
}
