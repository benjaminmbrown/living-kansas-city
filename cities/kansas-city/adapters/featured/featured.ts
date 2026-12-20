import { defineAdapter } from "../../../../server/src/core/adapter.ts";

/**
 * Featured places and who is hiring there, from a short hand-kept list (FEATURED below). Each place becomes two map items: the
 * place itself (layer "Featured") and, when it lists a careers page, a hiring marker beside it (layer "Hiring"). The layers and their
 * icons are declared in city.json. A real hiring feed (#15) will replace the hand-kept careers links.
 *
 * Every entry is a business, never a person. Words come from the business's own site; the address from its contact page, located
 * with the US Census geocoder (an address-range estimate, so it can sit a few metres off the building).
 */
type Place = { id: string; name: string; about: string; address: string; lat: number; lon: number; url: string; careers?: string; checked: string };

const FEATURED: Place[] = [
  {
    id: "torch-ai",
    name: "Torch.AI",
    about: "Torch is a reasoning infrastructure company.", // torch.ai homepage, read 2026-12-20
    address: "5250 W 116th Pl, Second floor, Leawood, KS 66211", // torch.ai/contact, read 2026-12-20
    lat: 38.917466, lon: -94.646921, // Census geocoder, 2026-12-20
    url: "https://torch.ai/",
    careers: "https://torch.ai/careers",
    checked: "2026-12-20",
  },
];

const featured = defineAdapter({
  id: "featured-kc",
  intervalMs: 24 * 3600e3,
  staleAfterMs: 7 * 24 * 3600e3,
  async poll(ctx) {
    ctx.setEntities(FEATURED.map((p) => ({
      id: `featured-kc:${p.id}`, kind: "place" as const, source: "featured-kc", basis: "observed" as const, label: p.name,
      lat: p.lat, lon: p.lon, t: Date.parse(p.checked),
      props: { about: p.about, address: p.address, url: p.url },
    })));
  },
});

const hiring = defineAdapter({
  id: "hiring-kc",
  intervalMs: 24 * 3600e3,
  staleAfterMs: 7 * 24 * 3600e3,
  async poll(ctx) {
    // a few metres east of the place, so the two markers do not sit on top of each other
    ctx.setEntities(FEATURED.filter((p) => p.careers).map((p) => ({
      id: `hiring-kc:${p.id}`, kind: "place" as const, source: "hiring-kc", basis: "observed" as const, label: `${p.name} is hiring`,
      lat: p.lat, lon: p.lon + 0.00035, t: Date.parse(p.checked),
      props: { company: p.name, openings: "See open positions", url: p.careers },
    })));
  },
});

export default [featured, hiring];
