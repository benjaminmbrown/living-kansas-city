# Subdivision, apartment complex and neighborhood names, and their cards

`names.ts` writes the small static files the page letters close-up views from, and `details.py` writes what a name's card
says when it is clicked. They sit beside the site's own files, so no tile release is needed. Run all three together, so
that the ids in the names and in the details are the same. Reading OpenStreetMap needs [Rust](https://rustup.rs), see `tools/bake/osm_cut.py`.

```sh
uv run --with shapely python cities/kansas-city/bake/names_osm.py .geo/kansas-city/osm/region.osm.pbf osm.json
CITY=kansas-city npx tsx cities/kansas-city/bake/names.ts osm.json cities/kansas-city/static/names shapes.json
uv run cities/kansas-city/bake/details.py shapes.json osm.json .geo/kansas-city/osm/region.osm.pbf .geo/kansas-city/overture/building.parquet
uv run cities/kansas-city/bake/pictures.py osm.json    # only to look for new pictures
```

## Names (`names.ts`)

- **Reads:** the OpenStreetMap extract the map bake downloaded, and Platte County's subdivisions and lots over ArcGIS REST (about ten requests, 1.5 s apart).
- **Writes:** `static/names/meta.json` and one `<cx>_<cz>.json` per 8 km cell; every run replaces them. It prints the counts.
- **Leaves out:** plat wording (lots, replats, phases), numbered buildings, names already on the map as a town or neighborhood, plats under 8 lots,
  small tracts, plats named for a person or firm, farmsteads, care homes and shelters, and business plats.
- **Shown by** `web/src/live/names.ts` when `city.json` has `"labels": { "names": "/names" }`, under the map's Labels setting.

## Cards (`details.py`)

- **Reads:** the files above, `web/public/city/places.json` (neighborhoods lettered from the map's own tiles), the Overture buildings the
  map bake downloaded, `areas.geojson` (towns), and Kansas City's neighborhood boundaries and registered neighborhood associations
  from data.kcmo.org (only each association's name, kind, website and ground are asked for, never its contacts).
- **Writes:** `static/names/d/<cx>_<cz>.json` (by label id), `d/places.json` (the neighborhoods), and `index.json` (every name, for search).
  The page fetches a detail file only when a name is clicked, and the index only when search is opened.
- **Houses** are buildings inside the outline that are classed as dwellings, or have no class, a footprint of 70 to 800 square metres and do
  not stand on commercial, retail or industrial ground. Apartment buildings are not houses. No count is shown under 8, under 3 houses a
  hectare, or, where Platte County records the lots, when the count is under 0.7 or over 1.2 of them. A neighborhood with more than a quarter
  of its buildings large or non-residential shows none. Townhomes that share a roof count once.
- **Buildings** of a complex are counted only when its outline is its ground (not just its mapped buildings), with touching footprints as one.
  No source used here states units.
- **Lots** are shown when the plats cover the outline, do not lie over one another, and have county numbers that are theirs alone.
- **Websites** are the community's own `website` tag in OpenStreetMap, or its neighborhood association's in the city's list. Only the scheme
  is ever added. Each address is asked for once and the answer kept in `websites.json`; one that does not answer, or answers 401 or 403, is
  left out. `"drop": "why"` there takes a wrong one out.
- **Homes associations** (`hoas.py cards`, after every run of `details.py`) come from `hoa_sites.json`: pages found by looking for a place by
  name, kept only when the page itself was read and says it is about that place. No board members, phones or addresses. A card without one does
  not mean there is no association. `hoas.py` alone writes the layer of associations registered with Kansas City, Missouri.
  `"builder": true` there marks the page of the company that laid a subdivision out or builds in it. Those were matched by name and town, and
  then read: many names are used twice in the area, and a page for the other one is worse than none.
- **Pictures** are listed by hand in `pictures.json`, keyed `"Name|Town"`, and put on the cards by `details.py` and `hoas.py cards`. More than
  one makes a gallery. See below.
- Nothing about residents, owners or value is read or written.

## Pictures (`pictures.py`)

Looks on Wikimedia Commons and writes candidates to `pictures-found.json`, which is not committed. A file is offered only when it is in
one of Commons' categories of the area's neighborhoods, or is the picture or category Wikidata records for the item OpenStreetMap tags the
neighborhood with, and only under public domain, CC0, CC BY or CC BY-SA. It does not use geotags. It asks once every three seconds and waits
when told to. Look at each candidate before copying it to `pictures.json`: it must show that neighborhood, and its subject must not be a
person, a private home or a sculpture (outdoor sculpture stays its maker's work). Check the author reads as a name: some files hold a
description in that field, and the file's page says who took it.

Pictures of subdivisions and complexes were found the other way round, by asking Commons for files whose camera stood inside an outline
(2026-12-26: 232 free photographs, 22 kept, for 16 places). Most show food, people or the view from orbit, so where the camera stood is only a
reason to look: a building is kept when its name and the card's agree, a street or a trail when it is plainly the place.

## License

The names, outlines and counts are derived from OpenStreetMap, so they are offered under the ODbL 1.0; see `static/names/NOTICE`.

Places the map data has no name or outline for, or that are drawn in more detail, are in `listings/`, one file each. Run `CITY=kansas-city python tools/bake/listings.py <tiles>` after `details.py` and `hoas.py cards`; it adds their cards again.
