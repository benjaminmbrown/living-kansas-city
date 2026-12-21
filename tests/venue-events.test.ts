import { describe, expect, it } from 'vitest';
import { Db } from '../server/src/core/db.ts';
import { Store } from '../server/src/core/store.ts';

/** A venue's card lists what it held recently: past events at that venue only, newest first, one per title and day. */
describe('venue event history', () => {
  it('finds past events at the venue and not its neighbours', () => {
    const db = new Db(':memory:'), store = new Store(), day = 864e5, now = Date.now();
    const ev = (id: string, venue: string, start: number, lat = 39.0989, lon = -94.5837) => ({ id, kind: 'concert', source: 's', title: id, lat, lon, t: start, start, severity: 0, basis: 'scheduled', props: { venue } }) as any;
    store.setEvents('s', '', [ev('a', 'midland', now - 2 * day), ev('b', 'midland', now - 9 * day), ev('c', 'power-light', now - 1 * day, 39.0981, -94.5822), ev('d', 'midland', now - 40 * day)]);
    db.writeEvents(store, new Map());
    const got = db.eventsAtVenue('midland', 39.0989, -94.5837, now - 30 * day, now).map((e) => e.id);
    expect(got).toEqual(['a', 'b']);
  });
});
