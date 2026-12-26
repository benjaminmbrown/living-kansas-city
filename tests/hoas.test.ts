import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGES } from '../web/src/live/community.ts';

const at = (p: string) => new URL(`../cities/kansas-city/${p}`, import.meta.url), text = (p: string) => readFileSync(at(p), 'utf8');
const layer = JSON.parse(text('static/hoas/kcmo.json')), sites = JSON.parse(text('bake/hoa_sites.json')).places as Record<string, any>, seen = JSON.parse(text('bake/websites.json'));
/** an email address or a phone number: the people who run an association are nobody's business here */
const PERSON = /[\w.-]+@[\w-]+\.[a-z]{2,}|\(?\b\d{3}\)?[ .-]\d{3}[.-]\d{4}\b/i;

describe('homes associations', () => {
  it('say when the list is from and hold nothing about the people who run them', () => {
    expect(layer.asOf).toBe('2021-08-23'); expect(layer.districts.length).toBeGreaterThan(100); expect(new Set(layer.districts.map((d: any) => d.id)).size).toBe(layer.districts.length);
    for (const d of layer.districts) { expect(d.name + JSON.stringify(d.rows)).not.toMatch(PERSON); expect(d.rows.map((r: any) => r[0]).filter((k: string) => !['Area', 'Status', 'Outline drawn or changed'].includes(k))).toEqual([]); }
    expect(JSON.stringify(Object.values(sites).map(({ url, pages, ...r }) => r))).not.toMatch(PERSON);
  });
  it('lie on the map, and inside Kansas City, Missouri rather than across the state line, which south of the river is a meridian', () => {
    const b = JSON.parse(text('city.json')).bounds; for (const d of layer.districts) for (const r of d.rings) { const [lat, lon] = [r[0] / 1e5, r[1] / 1e5]; expect(lat > b.south && lat < b.north && lon > (lat < 39.1 ? -94.609 : b.west) && lon < b.east, `${d.name} ${lat} ${lon}`).toBe(true); }
  });
  it('link only to sites that answered and were not taken out by hand', () => {
    const good = new Set(Object.entries(seen).filter(([, r]: any) => r.ok && !r.drop).flatMap(([u, r]: any) => [u, r.final])); for (const d of layer.districts) if (d.web) expect(good.has(d.web), d.web).toBe(true);
  });
  it('put on a card the page found for that very place, and links within that site only', () => {
    const on: Record<string, any> = {}; for (const f of readdirSync(at('static/names/d'))) if (f.includes('_')) for (const [k, v] of Object.entries<any>(JSON.parse(text(`static/names/d/${f}`)))) if (v.a) on[k] = v.a;
    expect(Object.keys(on).length).toBeGreaterThan(5); const host = (u: string) => new URL(u).hostname.split('.').slice(-2).join('.');
    for (const [k, a] of Object.entries(on)) { expect(a).toEqual(sites[k]); expect(a.checked).toMatch(/^\d{4}-\d\d-\d\d$/); for (const [p, u] of Object.entries<string>(a.pages ?? {})) { expect(PAGES[p]).toBeTruthy(); expect(host(u)).toBe(host(a.url)); } }
  });
  it('call a company that builds there a builder, never the association, and keep out places that only share a name', () => {
    const firms = /rodrock|huntmidwest|gabrielhomes|lambiehomes|summithomes|donjulian|daverichards/;
    for (const [k, a] of Object.entries(sites)) { if (firms.test(a.url)) expect(a.builder, k).toBe(true); expect(a.builder && a.rental, k).toBeFalsy(); }
    // Bristol Highlands by Lambie is in Lenexa and Prairie Ridge by Summit in Spring Hill; the map's own are in Kansas City, Missouri and Prairie Village
    for (const id of ['w499184644', 'w546723368', 'w1039176719', 'w918373320']) expect(sites[id], id).toBeUndefined();
  });
});
