import { describe, expect, it } from 'vitest';
import { calledOff, civicAddress, civicTimes, visitCard, visitDay } from '../adapters/culture/events.ts';
import { matchVenue } from '../adapters/culture/_venues.ts';

describe('kc events', () => {
  it('reads CivicPlus times, and treats 12:00 AM - 11:59 PM as all day', () => {
    const a = civicTimes('December 21, 2026', '07:00 PM - 09:30 PM')!;
    expect(new Date(a.start).toISOString()).toBe('2026-12-22T01:00:00.000Z'); expect(a.end! - a.start).toBe(2.5 * 3600e3); expect(a.allDay).toBe(false);
    expect(civicTimes('December 23, 2026', '12:00 AM - 11:59 PM')!.allDay).toBe(true);
  });
  it('takes the street address out of a CivicPlus description', () => {
    expect(civicAddress('&lt;strong&gt;Location:&lt;/strong&gt; &lt;br&gt;11110 Johnson Drive&lt;br&gt;Shawnee, KS 66203&lt;br&gt;&lt;strong&gt;Description:&lt;/strong&gt;')).toBe('11110 Johnson Drive, Shawnee, KS 66203');
  });
  it('keeps the address of an event that has no description after it (Spring Hill council meetings were dropped)', () => {
    expect(civicAddress('&lt;strong&gt;Event Time: &lt;/strong&gt;05:00 PM - 08:00 PM&lt;br&gt;&lt;strong&gt;Location:&lt;/strong&gt; &lt;br&gt;401 N. Madison St.&lt;br&gt;Spring Hill, KS 66083')).toBe('401 N. Madison St., Spring Hill, KS 66083');
    expect(civicAddress('&lt;strong&gt;Event date:&lt;/strong&gt; December 25, 2026')).toBe('');
  });
  it('leaves out a meeting the city calls off in its title', () => {
    for (const s of ['Canceled - City Council Meeting', 'CANCELLED: Planning Commission', 'Postponed Open House']) expect(calledOff(s)).toBe(true);
    for (const s of ['City Council Meeting', 'DELAYED: South - Trash and Recycling Pickup']) expect(calledOff(s)).toBe(false);
  });
  it('reads a Visit KC card and places it from the listing markers, linking the event page not its category', () => {
    const html = '<div id="post-42" class="post-42"><a href="https://www.visitkc.com/events/type/exhibits/">Exhibits</a><span>Dec 21</span><span>Exhibits</span><h3><a href="https://www.visitkc.com/events/holiday-reflections/">Holiday Reflections</a></h3><span>Union Station Kansas City</span></div>';
    expect(visitCard(html)).toMatchObject({ id: '42', title: 'Holiday Reflections', venue: 'Union Station Kansas City', link: 'https://www.visitkc.com/events/holiday-reflections/' });
    const [r] = visitDay({ posts: [{ type: 'event', content: html }], markers: [{ postId: 42, lat: 39.0847, lng: -94.5841 }] }, '2026-12-21');
    expect(r).toMatchObject({ lat: 39.0847, lon: -94.5841, allDay: true });
  });
  it('matches venue names, preferring a building over its district', () => {
    expect(matchVenue('The Midland, Power & Light District')?.key).toBe('midland');
    expect(matchVenue('somewhere unknown')).toBeUndefined();
  });
});
import { slug } from '../adapters/culture/events.ts';
describe('event places as venues', () => {
  it('gives each place a stable key the history endpoint accepts', () => {
    const k = 'vk-' + slug('Iron Horse Bar & Grill – Lee’s Summit');
    expect(k).toBe('vk-iron-horse-bar-grill-lee-s-summit'); expect(/^[a-z0-9-]{1,60}$/.test(k)).toBe(true);
  });
});
