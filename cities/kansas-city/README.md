# Living Kansas City

Kansas City, Missouri and Kansas, on the Living Boston engine. The bounds take in downtown, KCK, the Northland to MCI, and
Johnson County to Olathe (38.85 to 39.35 N, -94.90 to -94.25 E, about 56 by 56 km).

## Bake

Kansas City straddles two states, and the bake reads one OpenStreetMap extract. Geofabrik's smallest extract covering both is the
whole US Midwest (2.5 GB), which is what `bake.json` names as a fallback. The faster route merges the two state files (about 320 MB) and
puts the result where the bake looks first. `tools/bake/world.sh` skips the download when `region.osm.pbf` is already there:

```sh
mkdir -p .geo/src .geo/kansas-city/osm
curl -fSL -o .geo/src/missouri.osm.pbf https://download.geofabrik.de/north-america/us/missouri-latest.osm.pbf
curl -fSL -o .geo/src/kansas.osm.pbf   https://download.geofabrik.de/north-america/us/kansas-latest.osm.pbf
uv run --with 'osmium>=4' python cities/kansas-city/bake/merge_osm.py .geo/kansas-city/osm/region.osm.pbf .geo/src/missouri.osm.pbf .geo/src/kansas.osm.pbf
CITY=kansas-city npm run bake
```

`merge_osm.py` reads both files, keeps one copy of each object the two share along the state line, and writes one sorted file
(about 1 minute, 43.6 M nodes, 4.2 M ways and 55 k relations on 2026-12-20). To refresh the map, delete the `.geo/kansas-city/osm/` files and run the
steps again.

`bake.json` `gtfs` is RideKC's static GTFS (`https://ridekc.org/static-gtfs`, which redirects to the current zip). It has 30 KCATA routes,
the KC Streetcar among them as a tram line.

## Neighborhood cards

Clicking a neighborhood, subdivision or complex name opens a card (`bake/NAMES.md` says how it is baked). Its sources:

| Used for | Source | Terms |
|---|---|---|
| Names, outlines, buildings, websites | OpenStreetMap, Overture Maps Foundation | ODbL 1.0, credited; the baked files are offered under it (`static/names/NOTICE`) |
| Lot counts, some outlines | City of Parkville and Platte County, Missouri | "Users are granted permission to use, copy, and distribute the data for personal, educational, or commercial purposes, provided attribution is given to the City of Parkville and/or Platte County as appropriate" (https://www.arcgis.com/home/item.html?id=cf03ccebd72548c0a4e9b07d78a51450) |
| Neighborhood outlines and association websites | data.kcmo.org `vq6h-tqrf`, `58bj-mewu` | City ordinance 150865, sec. 2-2134(a): "datasets published on the Open Data Portal shall be explicitly placed into the public domain". The datasets' own pages state no licence or refer to data.kcmo.org/terms, whose disclaimer the site carries. Text of the ordinance read at https://opendatapolicyhub.sunlightfoundation.com/collection/kansas-city-mo-2015-10-08/ |
| Pictures | Wikimedia Commons | each file's own licence (public domain, CC0, CC BY, CC BY-SA), shown with its author under the picture; relayed, not copied |

## Settings worth knowing

- `airport.geoidM` is -33: the EGM2008 geoid at MCI (pyproj, EPSG:4979 to 4326+3855) puts sea level 32.9 m above the ellipsoid.
- There is no `sea`. Kansas City has no harbor, and ship feeds will be switched off.

## Status

Live RideKC buses and the KC Streetcar come from KCATA through Swiftly, set up in `city.json` under `transit`. The feed needs a
free key (<https://goswift.ly/api-key>) in `.env` as `KCATA_SWIFTLY_KEY` and stays off without one. The key allows 180 requests per
15 minutes and the server makes 60. Swiftly's licence needs an end-user agreement, which is `static/terms.html`, and bars copying the
data, so vehicles are never stored (`"history": false`).

## Porting to upstream

There is no separate core repository: RealMithrandir/living-boston is the engine, and every city is a fork of it. Living World
(RealMithrandir/living-world) is only the globe and the list of cities. A feature for every city goes to living-boston as a pull request.

- **City-only changes** stay in `cities/kansas-city/` and never conflict with upstream.
- **Engine changes** (`server/`, `web/`, `shared/`, `tools/`) are made on their own branch from `upstream/main`, in a worktree, one feature per branch:
  `git worktree add -b feat/<name> ~/lkc-<name> upstream/main`. Merge that branch into `main` to use it here, and open the pull request from the same branch.
  After upstream merges it, the daily sync (`.github/workflows/sync-upstream.yml`) brings it back with nothing to merge.
- **Make engine features generic and opt-in**, driven by `city.json` the way `newsletter`, `units` and `seasons` are.
- **Never mix the two** in one commit. Issues headed upstream carry the `type:upstream` label.

## Towns

`areas.geojson` holds the 75 incorporated cities, towns and villages inside the map (US Census Bureau cartographic boundary
files, 2024, `cb_2024_29_place_500k` and `cb_2024_20_place_500k`, public domain; census-designated places left out; clipped to
the bounds). The bake turns them into the map's named areas: the town picker in City activity, the neighborhood explorer, and
which areas get town streets and lamps. Names shared by both states carry the state (`Kansas City, MO` and `Kansas City, KS`).
