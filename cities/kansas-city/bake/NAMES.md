# Subdivision and apartment complex names

`names.ts` writes the small static files the page letters close-up views from. They sit beside the site's own files, so no tile release is needed.

```sh
python cities/kansas-city/bake/names_osm.py .geo/kansas-city/osm/region.osm.pbf osm.json     # needs pyosmium; about a minute
CITY=kansas-city npx tsx cities/kansas-city/bake/names.ts osm.json cities/kansas-city/static/names
```

- **Reads:** the OpenStreetMap extract the map bake downloaded, and Platte County's subdivisions and lots over ArcGIS REST (about ten requests, 1.5 s apart).
- **Writes:** `static/names/meta.json` and one `<cx>_<cz>.json` per 8 km cell; every run replaces them. It prints the counts.
- **Leaves out:** plat wording (lots, replats, phases), numbered buildings, names already on the map as a town or neighborhood, plats under 8 lots,
  small tracts, plats named for a person or firm, farmsteads, care homes and shelters, and business plats.
- **Shown by** `web/src/live/names.ts` when `city.json` has `"labels": { "names": "/names" }`, under the map's Labels setting.
- **License:** the files are derived from OpenStreetMap, so they are offered under the ODbL 1.0. Credit OpenStreetMap contributors, and the City of
  Parkville and Platte County, Missouri.
