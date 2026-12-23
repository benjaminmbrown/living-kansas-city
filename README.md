# Living Kansas City

**A miniature Kansas City that moves with the real city.** Buses, the streetcar and planes are drawn where they really are. The sky follows
the weather over the city, and dusk falls when the sun sets over the river bluffs.

**Live at [livingkc.org](https://livingkc.org).** Part of [Living World](https://world.pja.fyi), a globe of places people have built.
Built on [Living Boston](https://github.com/RealMithrandir/living-boston).

The map covers both sides of the state line: downtown and the Crossroads, the Plaza, KCK, the Northland out to MCI, and Johnson County
down to Olathe.

## Contributing

Contributions and pull requests are welcome: a missing place, a local feed, a fix, an idea. Start with [CONTRIBUTING.md](CONTRIBUTING.md), or
[report a bug or suggest a feature](https://github.com/benjaminmbrown/living-kansas-city/issues/new/choose).

## Status

An early build. What works today and what is next:

| | |
|---|---|
| **Working** | The map, from OpenStreetMap, Overture Maps and open elevation tiles: buildings, terrain, rivers, streets, trees and street lamps. Aircraft around MCI with runway use, weather, sun, moon and satellites, earthquakes, wildlife sightings. |
| **Next** | RideKC buses and the KC Streetcar live (waiting on a data key). Missouri and Kansas river levels, National Weather Service alerts, KCMO open data (311, permits), game days at Arrowhead and Kauffman. |
| **Later** | Better building heights from LiDAR, neighborhoods, building records, tours, old maps. |

Every item shows its source, its age, and whether it is *observed, estimated, scheduled, historical* or *simulated*.

## Run it

Needs Node 22.12 or newer and [uv](https://docs.astral.sh/uv/). The bake and the scripts are POSIX shell: on Windows, work inside WSL.

```sh
git clone https://github.com/benjaminmbrown/living-kansas-city && cd living-kansas-city
npm install
echo "CITY=kansas-city" >> .env
npm run bake      # builds the map; see cities/kansas-city/README.md for the faster two-state OpenStreetMap step
npm run dev       # http://localhost:5173
```

No keys are needed for what works today.

## Using it

Drag to pan, right-drag to turn and tilt, scroll to zoom. On touch, pinch and twist. Click anything; double-click a vehicle to ride along.
`/` search · `L` layers · `P` places · `T` time and playback · `M` ambient · `H` hide interface · `?` about

## How it works

```
 public sources ──► adapters ──► store ──► one shared stream ──► browser
                       │           ├──► rules ──► observations
                       │           └──► SQLite history
 OSM · Overture · elevation ──► bake ──► compressed tiles ──► browser
```

Three.js with hand-written shaders, one Node process, SQLite, server-sent events. Everything about Kansas City is in
`cities/kansas-city/`. The engine around it is Living Boston's, and engine updates come from upstream with `git pull upstream main`.
Details: [ARCHITECTURE.md](ARCHITECTURE.md), [writing an adapter](docs/ADAPTERS.md), [starting a city](docs/NEW_CITY.md).

## Data

OpenStreetMap, Overture Maps, USGS, NOAA and the National Weather Service, Open-Meteo, community ADS-B receivers, iNaturalist, and RideKC's
published schedules. Licenses and attribution: [DATA_LICENSES.md](DATA_LICENSES.md). Each Kansas City feed has a record under
`cities/kansas-city/registry/` saying who publishes it and under what terms.

Privacy by design: nothing about a named person, no medical calls, and crime and fire records only as delayed, generalized aggregates.

## Known limits

- Building heights come from public lidar (Missouri mostly 2020, Kansas mostly 2018) where it has them. A tower built since then, with no recorded height, comes out too short.
- Street cars, lit windows and some lamps are simulated.
- Tuned on desktop GPUs in Chrome. Safari, Firefox and integrated graphics get lighter settings and little testing.

## Credits

Built on [Living Boston](https://github.com/RealMithrandir/living-boston) by [Philip Anderson](https://pja.fyi), and part of
[Living World](https://world.pja.fyi). The engine's worldwide bake was adapted from [living-kerry](https://github.com/seanhorgan/living-kerry)
and [living-dublin](https://github.com/seanhorgan/living-dublin).

Code is [MIT](LICENSE). Data keeps its own licenses. Not affiliated with or endorsed by KCATA, RideKC, the City of Kansas City, the Unified
Government of Wyandotte County, Johnson County or any data provider. Not for navigation or safety decisions.
