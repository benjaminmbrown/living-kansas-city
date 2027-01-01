# Start a city

A city is one folder, `cities/<id>/`. The engine around it draws the place, runs the feeds and serves the page, and it does
not name any city. This guide takes you from coordinates to your own streets with live aircraft, ships and weather in an
afternoon, and then to the local feeds that make it yours.

Boston is the reference: `cities/boston/` uses every part described here. Seattle (`cities/seattle/`) is the small example,
built by following this page: 590,000 buildings, about 350 buses and trains, 50 aircraft and the ships on Puget Sound, from two
JSON files and one 25-line feed. It is an example to read, not a finished city.

## 1. Make the folder

You need Node 22.12 or newer, git, and [uv](https://docs.astral.sh/uv/) for the bake. Everything runs on Linux and macOS. On
Windows, work inside [WSL](https://learn.microsoft.com/windows/wsl/install): the bake and the start script are shell scripts.

[Fork the repository](https://github.com/RealMithrandir/living-boston/fork) on GitHub, so your city has a home of its own, then:

```sh
git clone https://github.com/YOUR-NAME/living-boston && cd living-boston
npm install
npm run new-city -- lisbon "Lisbon" 38.72 -9.14 17
```

The arguments are a folder name, the city's name, the latitude and longitude of its centre, and half the width of the area
in kilometres (14 if left out; up to 60). It writes two files:

- **`city.json`**: the place. Centre, bounds, time zone, the nearest airport with its runway ends, an opening view, and words.
- **`bake.json`**: what to build the map from, with the OpenStreetMap extract for your region already looked up.

You can rename your fork (to `living-lisbon`, say) in its settings. GitHub switches Actions off in a new fork: open its Actions
tab and enable them, and every push is checked the way this repository's are, your city included.

Then check what it guessed:

- **Bounds.** Widen them to take in the harbor, the airport or a neighbouring town. The centre must stay inside.
- **`bake.json` "osm".** The address of an OpenStreetMap extract that covers the place. The command picks the smallest one in
  [Geofabrik](https://download.geofabrik.de/)'s list that holds your centre, and says so if your bounds reach past it, as they can
  near a border. If you widen the bounds, check the extract still contains them.
- **`airport.geoidM`.** The geoid height at the airport, in metres. Left at 0, aircraft are drawn a few tens of metres too high or low.
- **`sea`.** `[south, west, north, east]` of the water you want ships on. Left out, the bounds are used.
- **`vats`.** Silos, grain bins, storage tanks and chimneys: `CITY=<id> python tools/bake/vats.py area.osm.pbf HEIGHTS OUT.json [--aerial DIR] [--towers tanks.json] [--measured FILE.json] [--tiles DIR]`. `--measured` is a list of chimneys with heights, widths and warning lights known from elsewhere (cities/kansas-city/bake/chimneys.py makes one from laser points and the FAA's obstacle file); with `--tiles`, a building of the tiles that is really the chimney is taken away as the page loads. Their outlines are OpenStreetMap's and their heights a laser survey's.
  They take the place of buildings of the tiles, which would have windows and a gable. One that the survey did not find stays as it is.
- **`tanks`.** Water towers, `{ "tanks": [...] }` in a file among the static files: place, height, half the width of the tank, one of four shapes and the paint.
  Kansas City's were measured from laser surveys and aerial photos; see `web/src/live/tanks.ts` for the fields.
- **`signs`.** Traffic signals, stop, yield and speed limit signs: the path of a file among the static files, made by `tools/bake/signs.py` from
  OpenStreetMap extracts. Signs that are not mapped are put where one would expect them, and their cards say so. When signals change is made up. For places that drive on the right. The bake needs [Rust](https://rustup.rs).
- **`power`.** Overhead power lines with their towers and poles: the path of a file among the static files, made by `tools/bake/power.py` from OpenStreetMap
  extracts, with heights from a laser survey if you have one. Lines that are not mapped are not made up, and in many places that is most of the small ones.
  Once the layer is highlighted, the lines show at every zoom in the color of their voltage (`web/src/live/network.ts`).
- **`pits`.** The ground inside quarries (`landuse=quarry`), which map data has as an outline alone: `CITY=<id> python tools/bake/pits.py region.osm.pbf cities/<id>/static/pits AERIAL_DIR` cuts it from aerial web map tiles that may be used for this, such as the public domain imagery of the USGS. `"/pits/index.json"`. Credit the source.
- **`canopy`.** The colour of the trees from high up, where single trees are not drawn: `{ "url": "/canopy/cover.webp", "box": [west, north, width, height] }`. `python tools/bake/canopy.py TILES
  cities/<city>/static/canopy/cover.webp` makes the picture from the trees in the tiles and prints the box. Run it again when the trees change.
  It also writes `cover-small.webp`, half the size, for the lightest setting: name it as `"small"`.
- **`glow`.** The same for the street lamps at night: `{ "url": "/glow/lamps.webp", "box": [west, north, width, height] }`, from `python tools/bake/lampglow.py TILES
  cities/<city>/static/glow/lamps.webp`. Without it a city is dark beyond the range of its single lamps.
- **`highways`.** Numbered highways with their shields, found in the search by any usual name ("i-35", "k10", "hwy 69"), off at the start if you list `highways` in `layersOffAtStart`: the path of a file among the static files, made by
  `tools/bake/routes.py` from OpenStreetMap extracts. A click on a highway lights all of it, with the layer on or off. The shields are drawn plainly in the page's style sheet.
- **`rails`.** Train tracks as lines at every zoom, by kind, off at the start if you list `rails` in `layersOffAtStart`: the path of a file among the static
  files, made by `tools/bake/rails.py` from OpenStreetMap extracts.
- **`trains`.** Freight trains on the city's real main lines, by a made-up timetable that repeats: the path of a file among the static files. Trains, cards and
  layer all say they are simulated. `cities/kansas-city/bake/trains.py` makes one from OpenStreetMap extracts.
  `tools/bake/horns.py` adds the seconds at which trains come to roads that cross the track. With them, and sounds switched on, trains sound the horn there:
  from the front of the train as it is drawn, as loud as at that distance from the camera. Engine and wheels are heard close by, from the nearest car, with or without that file.
- **`railCrossings`.** With `trains`: crossed boards, lights and gates where roads cross tracks, in the layer of `signs`: `CITY=<id> python tools/bake/railroad.py region.osm.pbf cities/<id>/static/trains/index.json cities/<id>/static/trains/crossings.json`.
  What stands at a crossing is assumed from the road and the track unless OpenStreetMap says. The lights flash and the gates come down for the made-up trains, and the simulated traffic waits. Run it again whenever the trains are made anew.

There is nothing to set up for walks, bike rides and drives (`web/src/live/outing.ts`): they find their way over the streets and sidewalks the ground is drawn from.
- **`boats`.** Made-up boats on the city's lakes and large rivers: the path of a file among the static files, made by `tools/bake/boats.py` from the layers that
  the bake reads. How many are out follows the season and the hour, by guess. The layer says that they are simulated.
- **`lots`.** With `lawns`, a folder in `static/` with the real outlines of lots, such as `"/lots"`, so that lawns end where the property does. `index.json` holds `tiles` (names like `"-11_16"`), `updated` and `by`; each `<tx>_<ty>.json` holds outlines and the lines two lots share, as described at the top of `cities/kansas-city/bake/lots.py`. Houses in tiles without a file, and houses on no lot, get a yard worked out from where the houses stand. Publish shapes only, and only where the source allows it. `lotLines` names a layer that also draws the edges as thin lines close up, off at the start; say in the name which places have them.
- **`crossings`.** `"/crossings"`, the folder `tools/bake/crossings.py` writes from OpenStreetMap: crosswalks painted where and how the map says, with a ramp at each kerb. The tiles need no new bake.
- **`sidewalks`.** `{ "flush": [[longitude, latitude, radius in metres], ...] }`. Without it every street has a band of sidewalk against the road. With it the walks on the map are paved with rounded corners and the band shrinks to a kerb. A street that has lamps but no walk on the map gets one on one side or both, behind a strip of grass, and a street of homes without lamps gets one on one side or none; that is a guess. So is what each is made of: new, old, pebbled or scored concrete, brick or asphalt, the same through a stretch of town (web/src/engine/sidewalks.ts). `flush` lists town centres, where walks do lie against the road.
- **`earthworks`.** `true` draws building sites as earth that machines have worked over, with their tracks, gravel, standing water and grass left between. The pattern is made up; the outlines are the map's.
- **`stalls`.** `true` paints stalls in car parks and puts simulated cars in some of them by the hour (web/src/live/parked.ts, a layer of its own); now and then one backs out and drives to a street, or comes from there (web/src/live/parking.ts, along the ways of web/src/engine/drives.ts), along the aisles the map has or in rows of their own (web/src/engine/stalls.ts), stands lights in the larger lots where nobody has mapped any, and gives each lot one of three surfaces: worn asphalt, dark asphalt that was sealed not long ago, or concrete. Outlines and aisles are the map's; stalls and surfaces are a guess. Where `lawns` lays driveways, some of them have a car or two as well: which ones is drawn by lot for each day and stays so all day, so that nothing tells when a home is empty. **`driveways`** adds those that OpenStreetMap has, where the page lays none: `CITY=<id> python tools/bake/driveways.py area.osm.pbf TILES OUT_DIR`.
- **`tracks`.** `true` draws train tracks as a bed of ballast with ties and steel rails, the rails alone where a road crosses or a streetcar runs in the street (web/src/engine/tracks.ts). Where the tracks lie is the map's; what they are made of is a guess: wood ties mostly, concrete under some, and worn, weedy ground where several run side by side.
- **`daylight`.** `true` lights a clear day the way photographs from the air have it: a nearly white sun when it is high, a bright sky, grass and leaves darker and cooler than the palette, and sunlit concrete that comes near white (`DAYLIGHT` in web/src/engine/sky.ts). Nights and sunsets stay as they are.
- **`roundabouts`.** `"pavers"` draws roundabouts with an apron of red pavers, a planted bed in the middle and islands of pavers between the ways in and out (web/src/engine/circles.ts). They look alike everywhere, which is a guess. Leave it out where they are built otherwise. Traffic goes round one way with or without it.
- **`lawns`.** `true` gives houses driveways where the map has none, a front door with a walk to that driveway, beds and shrubs along the front (web/src/engine/gardens.ts, all made up), mows each yard in its own way (web/src/engine/yards.ts), and draws land without a use on the map, and land with homes on it, as mown grass that is green or dormant with the season. Leave it out for
  a dry city, or one built up from wall to wall.
- **`pitches`.** Lines and equipment for sports fields and courts: the path of a file among the static files, made by `tools/bake/pitches.py` from the same OpenStreetMap
  extract. Outlines and sports are the map's; the markings are the usual ones of each sport, fitted to the outline. Left out, fields stay plain.
  An irregular ball field can fit from more than one corner. If an aerial picture shows the infield elsewhere, say where home plate is in a file and pass it with `--homes`: `{"<way>": [lon, lat]}`,
  with a heading in degrees as a third number if the outline does not give it away. `python tools/bake/test_pitches.py` checks the rule.
- **`text.can`.** What a visitor can do on the map, as `["A few words.", "A sentence."]` pairs. With it, a first visit opens the list until the visitor asks not to see it
  again, and About starts with it. Left out, the short welcome card shows.
- **`creekColor`.** The same for creeks and rivers drawn as lines (`waters`), where they differ from lakes.
- **`silt`.** A color of its own for each lake and river, `{ "url": "/waters/silt.png", "box": [x, z, width, height] }`, measured on aerial pictures: `CITY=<id> python tools/bake/silt.py region.osm.pbf <tiles dir> cities/<id>/static/waters/silt.png AERIAL`, which prints the box. With `--missing` it lists the pictures it still needs. It takes `lakeColor` for the rest.
- **`lakeColor`.** The color of lakes, ponds, creeks and rivers seen from above, such as `"#3a4536"` for silty green water. Left out, they are a clear blue-green.
- **`herds`.** Made-up cattle, horses, bison and elk on the pastures around the city (the last two only where the map says they are kept): the path of a file among the static files, made by `tools/bake/herds.py` from
  OpenStreetMap extracts. The layer and each herd's card say that they are simulated, and whether the pasture is mapped or assumed.
- **`airports`.** Made-up parked planes, ramp vehicles and crews on the city's real aprons and at its mapped gates: the path of a file among the static files, made by `tools/bake/airports.py` from OpenStreetMap extracts, together with a file for `outlines` that gives each airport a card. A parked plane steps aside where a live one stands. Where the taxi lanes are mapped, some airliners are pushed back, taxi a round clear of the runways and come back to their gate, by a timetable that the bake makes so that no two meet (`tools/bake/taxi.py`). The file also has the mapped jet bridges, drawn as raised tunnels in place of the footbridges in the tiles, and terminals with no height on the map, which get the usual two storeys; say so in the `note` of the airports' `credit`.
- **`fleets`.** Made-up vehicles at the real stations and yards of the city's services (police, fire, ambulances, city works, bus yards, power, water, waste, schools, rail yards, golf courses): the path of a file among the static files, made by `tools/bake/fleets.py` from OpenStreetMap extracts. They carry no name or badge. Add `--without waste` if the city also has `waste`.
- **`waste`.** Made-up garbage trucks on real residential streets, and machines at real landfills, transfer stations, recycling yards and scrap yards. `rounds` is the folder that `tools/bake/rounds.py` fills: each truck goes along a few connected streets once each way and stops at the mapped houses on its right, from 6 am to 8 pm. `sites` is the file of `tools/bake/waste.py`; with `--more MORE.json` you say where on a site the work is, leave out a site that is closed, or add one the map lacks. Which streets are served, when and by whom is not known, so the layer says it is simulated. Either may be left out.
- **`sites`.** Made-up machines and crews on the city's real building sites: the path of a file among the static files, made by `tools/bake/sites.py` from
  OpenStreetMap extracts. The same run writes a file for `outlines`, which gives each site a card with what is to be built and when the site was last edited.
  A site that is not on the map yet can be added by hand with `--more`, and
  `tools/bake/cleared.py` then takes its trees out of the tiles. The crews work at any hour. The layer and every card say that they are simulated.
- **`parkland`.** Playgrounds, open shelters, docks, covered boat slips, fences and walls. Fences and docks are those of public parks, playgrounds and shelters also those of schools, churches and the like, but none beside a house outside such grounds: `CITY=<id> python tools/bake/parkland.py region.osm.pbf <geo dir> <tiles dir> cities/<id>/static/parkland/index.json
  --pitches cities/<id>/static/pitches/index.json`. Where things are is OpenStreetMap's; what a playground has is mapped for only a few, and the others get a usual set that their card owns up to. A shelter that is a
  building of the tiles becomes a roof on posts as the tile loads. Run it again after a bake with new buildings or heights, then `python tools/bake/test_parkland.py <the file> <pitches file> <zoo file>`, which finds anything drawn twice.
- **`furniture`.** Benches, picnic tables, bins, grills, drinking fountains, bicycle racks, information boards, guideposts, flagpoles, bleachers, hydrants, post boxes, water slides and, made up, deck chairs by the larger pools and the greens of miniature golf courses, in the layer of `parkland`, which it needs: `CITY=<id> python tools/bake/furniture.py region.osm.pbf <geo dir> <tiles dir> cities/<id>/static/parkland/index.json cities/<id>/static/furniture/index.json [--heights DIR] [--rides RIDES.json]`; the last two are for the slides, their heights and those that a theme park already has.
- **`plain`.** What is left as the plain map draws it although the city has more on file: a list of how the names of places in `stands`, `monuments` and `listings` begin, of the settings `rides`, `zoo` and `raceway`, of ids of `layers` and of sources, and of kinds of `furniture`.
- **`riprap`.** The stone on the water side of dams, laid into the ground: `CITY=<id> python tools/bake/riprap.py region.osm.pbf <tiles dir> AERIAL cities/<id>/static/riprap/index.json`. AERIAL is a folder of pictures as `greens.py` reads them, over the shores by dams (see `cities/kansas-city/bake/aerial.py`); a dam whose water side is green there keeps its grass.
- **`roadside`.** Bus stops, bollards, gates, barrier arms, billboards (blank), storm sirens, utility cabinets, charging stations, concrete blocks, shared bookcases, repair stands, fitness stations, clocks on a post, memorial stones (without words), old guns, cabooses, obelisks, planters, bag stations for dogs, water taps, oil wells, the gantries of highway signs (blank as well), and campers and tents in public campgrounds from spring to autumn, whose guests are made up, in the layer of `parkland`, which it needs: `CITY=<id> python tools/bake/roadside.py region.osm.pbf <tiles dir> cities/<id>/static/roadside --drawn cities/<id>/static/parkland/index.json`. Where they stand is OpenStreetMap's, what they look like is the usual for their kind. A gate stands open unless it is mapped as locked, private or closed to cars. Run it again after a bake with new buildings.
- **`graves`.** Headstones in cemeteries, in the layer of `parkland`, which it needs: `CITY=<id> python tools/bake/graves.py region.osm.pbf <heights dir> cities/<id>/static/graves`, with the surveyed heights that tools/bake/pitch.py describes. A stone stands where a laser survey found something small and alone in a mapped cemetery, as high as it was measured; its look is made up and it bears no name or sign. The survey misses many, and markers level with the lawn are not seen, so a cemetery that has only those stays a lawn.
- **`beds`.** Flowerbeds and planted gardens with blossoms in their season, and the plots of community gardens, in the layer of `parkland`, which it needs: `CITY=<id> python tools/bake/beds.py region.osm.pbf <tiles dir> cities/<id>/static/beds`. Where they lie is OpenStreetMap's (`leisure=garden`, `landuse=flowerbed`, `landuse=allotments`), what grows in them is made up. In a garden of more than 400 square metres only the ground beside its mapped walks is planted, and one mapped as private is left out. Run it again after a bake with new buildings.
- **`barriers`.** Fences, walls, retaining walls, hedges, guard rails and concrete barriers outside the parks, and cliffs (`natural=cliff`, as high as the ground falls there) and the tracks of the small trains that people ride in parks (`railway=miniature`), and the water that falls over weirs and waterfalls (`waterway=weir`, `waterway=waterfall`), in the layer of `parkland`, which it needs: `CITY=<id> python tools/bake/barriers.py region.osm.pbf cities/<id>/static/parkland/index.json cities/<id>/static/barriers --pitches cities/<id>/static/pitches/index.json --waters cities/<id>/static/waters --tiles <tiles dir>`, with the `--without` of parkland.py. The lines are OpenStreetMap's. Few say how high or of what they are: the others get the usual height, and are chain link, or among homes partly boards. A visitor loads only the files near by.
  That one is there is OpenStreetMap's; its look is the usual, and unless mapped it faces the nearest path. Run it again after `parkland.py` or a bake with new buildings.
- **`fountains`.** Basins, jets in ponds and splash pads, where the map has them: `CITY=<id> python tools/bake/fountains.py region.osm.pbf <tiles dir> cities/<id>/static/fountains/index.json`. How the water plays is a usual set, and it runs from mid April to mid October (`RUNS` in `web/src/live/fountains.ts`).
- **`people`.** Made-up people on park paths and trails, cyclists where bicycles may go, people on sidewalks among shops and restaurants, in zoos and theme parks in the warm months, between parking lots and the doors of churches, schools, shops, libraries and restaurants, and on some lawns, with crews that mow beside some large buildings on working days; with `parkland` and `pitches` also at playgrounds and on sports
  fields: `CITY=<id> python tools/bake/people.py region.osm.pbf <geo dir> cities/<id>/static/people/index.json`. The places are OpenStreetMap's. Who is there follows from the hour, the weekday, the month and the weather by rules in
  `web/src/live/people.ts`, not from any calendar or opening hours. They have no cards, and the lawns are a small random share of all, of which others are at work every twenty minutes, so that nothing reads as a record of a real household. The file also marks car parks beside apartments, at theme parks and zoos and at stadiums, for the parked cars.
- **Sounds** need no setting. The speaker button (B) turns them on; people, birds, weather and streets are recordings from elsewhere (`web/src/sound/recordings.json`, cut by `tools/sounds/cut.py`, credited in About), machines, bells and bands are worked out in `web/src/sound/clips.ts`. What is heard follows from what is drawn: rides, races, building sites, playgrounds, and venues with an event on now. Birds need `outlines` with the id `park-grounds` to know a park.
- **`showcase`.** What the full screen tour (M) circles, one stop after another: `name`, `lat`, `lon`, `dist` in metres, `tilt` in degrees, and perhaps `up`, the height in metres of the point looked at, such as halfway up a tower, and `day: true` for a place with
  nothing lit to see at night. Every fourth stop is followed by a train, a plane or a boat. Without it the tour goes to `places`.
- **`stands`.** Stadiums: `CITY=<id> python tools/bake/stands.py cities/<id>/bake/stands.json <points dir> cities/<id>/static/stands/index.json` builds their tiers, decks, ramps
  and walls from the points of a laser survey, lower seats dug into the earth included. The settings name the outline, the field, the color of the seats and where lamps and boards stand;
  the script's own text lists them. The seats fill and the lamps burn while an event of the city's own feeds is on there.
- **`monuments`.** Stone shafts and halls that a tower with windows is wrong for, in a small file written by hand: place, measures, outline of the map's own building, halls with flat, pitched or hipped roofs (of clay tiles, if you say so), columns, windows, slabs with curved tops for a ribbed shell, sheets of glass, metal or stone, cables, and whether a lit plume of steam stands on top at night. `web/src/live/monuments.ts` lists the fields.
- **`rides`.** A theme park: `CITY=<id> PARK_TOWN="Your City, State" python tools/bake/rides.py <area of the park, such as r7088215> region.osm.pbf cities/<id>/static/rides/index.json cards.json --heights <height maps> --surveyed <year> --tiles <tiles dir>`
  puts its coasters on their mapped tracks, as high as a laser survey saw them (`tools/bake/coasters.py`), with simulated trains, and draws its railway, slides, small rides and fences. `--look` gives a coaster's frame and colors, `--guess` names tracks younger than
  the survey, whose hills are made up. Name the park in `--without` of `parkland.py` too, or its fences are drawn twice. `cities/kansas-city/adapters/culture/rides.ts` shows how to make cards of the second file.
- **`zoo`.** A zoo in detail: `CITY=<id> ZOO_TOWN="Your City, State" python tools/bake/zoo.py <way number of the zoo> region.osm.pbf cities/<id>/static/zoo/index.json cards.json` takes its fences,
  walls, railway, chairlift and boat from OpenStreetMap, and puts made-up animals where the map says a kind is kept. The second file is for cards; `cities/kansas-city/adapters/culture/zoo.ts` shows how to use it.
  A farm that people visit is one more such file, and `zoo` then a list: write by hand which mapped pens there are and what the farm says it keeps (`cities/kansas-city/bake/farmstead.json`), and run
  `CITY=<id> python tools/bake/farmstead.py <that file> region.osm.pbf cities/<id>/static/farmstead/index.json cards.json`. It adds fences, animals, round bird cages, a track for pedal tractors and a horse-drawn wagon; the last two run in the season you give. In a listing, `"wall": "barn"` makes a building a red barn.
- **`works`.** The open tanks, basins and lagoons of water and sewage works, from OpenStreetMap: `CITY=<id> python tools/bake/works.py region.osm.pbf` makes the file. Their outlines are mapped; walls and
  water are drawn the usual way.
- **`listings`.** What someone knows of a single place, such as an apartment complex, that the map data lacks: how its buildings look, open carports, young trees, a pool deck. One small file for each
  place in `cities/<id>/bake/listings/`, as described at the top of `tools/bake/listings.py`, which makes the file named here. The map puts it into the tiles as they load, so it needs no new bake. The card of a building changed this way says where its look comes from and when it was last updated.
- **`masses`.** Tall buildings with their setbacks and crowns. The bake makes a block of a tall building, or a base with one tower; with a laser survey, `CITY=<id> python tools/bake/masses.py BUILDINGS.json POINTS.npz
  cities/<id>/static/masses/index.json --list` cuts each into the storeys it has and keeps only those that fit the survey clearly better than before. `cities/kansas-city/bake/masses.py` shows how to make the two input files from
  Overture and the USGS. No new bake is needed. `python tools/bake/test_masses.py` checks the rule.
- **`shelters`.** Canopies of filling stations, carports, picnic shelters and market sheds are roofs on posts, and the bake gives every building walls. `CITY=<id> python tools/bake/shelters.py BUILDINGS.parquet HEIGHTS
  cities/<id>/static/shelters/index.json [--more ids.json] [--fuel region.osm.pbf] [--land TILES]` lists what is mapped as a roof, a carport or a pavilion, with heights from a laser survey, and the map opens them as tiles load; those at filling stations are lit at night, and one that OpenStreetMap has as a marketplace of its own has stalls on weekend mornings, made up like all people (`people`), when no cars park under it. `python tools/bake/test_shelters.py` checks the rule.
- **Lawns between shops, offices and works.** Map data gives such land one outline, lawns and car parks together, and the map paves all of it. With aerial pictures of your city that you may use,
  `tools/bake/greens.py TILES OUT AERIAL [--heights HEIGHTS]` finds what is green in them and lays grass there. The top of the script says how the pictures are named. Run it after the farm fields and before the roofs.
- **Trees on paths.** A survey from the air finds the top of a tree, and its foot may stand some metres off. `tools/bake/aside.py TILES OUT` moves those that ended up on a path or in a street to its edge. Run it after trees are planted.
- **Pitched roofs on large buildings.** The bake gives pitched roofs to small, simple buildings. If your city has a laser survey, `tools/bake/pitch.py TILES OUT HEIGHTS` reads
  surveyed heights (one file for each square kilometre, described at the top of the script) and gives hipped, gabled or conical roofs to the apartments, schools and churches that have them. A building the survey does not clearly show stays flat. Run it last.
- **`farms`.** What grows in the fields around the city: up to eight crops, each with the weeks it is planted and cut, its height and its ripe color, from the
  farm service of your region. Fields then go through the year: tilled, first shoots, full rows, ripe, stubble; each has days of its own in those weeks. It
  needs tiles that `tools/bake/farms.py TILES OUT region.osm.pbf` has been over, which tells fields, meadows and pastures from plain grass. Run it after the
  bake and any other steps. Maps rarely say what grows in a field, so most crops are assumed, and the layer says so.
- **`raceway`.** A racetrack to draw, with a made-up race on it: cars, now and then a crash, and the crews that clear it, with floodlights
  and headlights at night. Give its `name` and `track`, the middle of the racing surface as [latitude, longitude] in the direction of
  racing. The layer and every card say it is simulated. Left out, there is none.
- **`towers`.** Tall lattice towers, such as a broadcast tower. They have no footprint, so without this they are missing. Give the measured shape,
  the paint, the floodlight after dark and the warning beacons; `shared/city.ts` says what each number is. Each opens a card with your `rows`.
- **`moreTowers`.** The same in a file among the static files, `{ "towers": [...] }`, for a city with many: they are fetched after the map and cost no
  more to draw than one. Give each an `id`. `cities/kansas-city/bake/towers.py` makes one from the FAA's Digital Obstacle File, which covers the United States.
- **`night`.** How much light there is on a clear night away from the lamps, against the usual 1. Less makes darker nights. The Moon needs no setting:
  its place, phase and light are worked out from the city's `center`, and it casts shadows when it is up.
- **`records`.** Where building records are, when they are a folder among the city's static files and not beside the tiles as `r/`. Their
  `meta.json` can name the `tiles` version they were matched to; on any other version the map shows none, and not a neighbour's.
- **`decorations`.** Holiday lights along the roofs of some of the houses after dark, by season: `name` (the layer's), `from` and `to` as `"MM-DD"` or
  `"thanksgiving"`, both included, the `share` of the houses that have them, and `sets` of up to four colours. `trees`, if given, is the share
  of the trees beside those houses that have lights too: round the crown of a small one, up the trunk of a tall one. Which houses and trees is
  drawn by lot and the layer says it is simulated. `all` lists places where every building is lit, such as a shopping district known for it, with `lat`, `lon`, `r` in metres,
  `colors` and, if they differ, its own `from` and `to`. Left out, there are none.
  `rides: true` strings the rides of a theme park with them as well (see `rides`).
- **Normal and Sim.** Nothing to set: a city with simulated life gets two buttons at the top of the layers panel. Sim shows all of it. Normal
  leaves out the people, the driving and parked cars as models, the crews, the boats and the freight trains, which are most of what the map asks of a
  phone, and paints the street traffic on the roads. Phones start in Normal, everything else in Sim. Each keeps its own choice of these layers
  (`simulated` and `setMode` in `web/src/live/layers.ts`).
- **`layersFolded`.** `true` starts every section of the layers panel closed, which helps when there are many. What a visitor opens stays open for them.
- **`treeLayer`.** `true` lists the trees as a layer, so that a visitor can switch them off. The street lamps stay.
- **`districts`.** Outlines to switch on and click, such as tax districts: a `file` among the static files, in the form at the top of
  `web/src/live/districts.ts`, and the layer's `name`. Several files (a list) show as one layer; no two districts may share an id. Off until the visitor switches it on. Left out, there is none.
- **`outlines`.** More outlines of the same form, each a layer of its own, such as school areas: an `id`, the layer's `name`, the `word` for one of
  them, its `file` and `color`, and a `credit` for the card. When several are on, one card names every area a spot lies in.
  With `"quiet": true` it is on from the start and shows only the place pointed at, such as school grounds; `areas` in its file gives a place's
  card buttons that show an outline of another layer, such as the area a school serves (`cities/kansas-city/bake/school_grounds.py`), and `web` its website.
  Parks are done the same way (`cities/kansas-city/bake/parks.py`): the card says `word` where the layer's own does not fit, the smallest come first
  in the file, and one with `unnamed` is kept out of the search. A place picked in the search gets the card and the outline of its ground.
- **`areas`.** Maps of kinds laid over the ground, such as zoning, one at a time, with a color key in the layer list. `web/src/live/areas.ts` says what
  the files hold, and `cities/kansas-city/bake/aims.py` makes them, and `outlines`, from a county's PDF maps.
  A source on the server can make one too, and keep it current: it calls `ctx.setMap(id, map)`, and the `file` is `/api/maps/<id>`
  (`cities/kansas-city/adapters/civic/kcpd-map.ts`). `"ground": true` keeps a map off buildings' cards, for counts that must not seem to be about one address.
- **`golf`.** A folder among the static files with golf holes and cart paths, and `edges.json`, the course outlines, in the form `districts` uses. Where the city also has a layer of made-up people, groups of golfers play these holes by day: they tee off, go to the ball, putt, talk, and now and then cheer a good shot, with the sounds that go with it (`web/src/live/golfers.ts`). Nobody plays from December to February. Most groups go by cart, on the mapped cart paths where they lead the right way (`web/src/live/buggies.ts`); a course with short holes and no cart paths on the map is walked, with the bag on the back or on a trolley, and so does one group in seven elsewhere. They go round the waters listed as `ponds`, except by a mapped path. Who plays and when is made up; no course's tee times are used.
- **`seasons`.** How leaves and grass follow the year. Left out, trees leaf in spring, turn in October and stand bare in winter, on
  a calendar tuned on Boston. `"south"` is the same calendar six months on, for a temperate city south of the equator.
  `"evergreen"` keeps trees in leaf and grass green all year, for a place without a leafless winter.
- **`units`.** How numbers and times are written. Left out (`"us"`): °F, mph, feet, knots and a 12-hour clock with the month
  first. `"metric"`: °C, km/h, metres and a 24-hour clock with the day first ("Thursday 10 December, 10:31"). The words stay English.

Every field is described in [`shared/city.ts`](../shared/city.ts), and the server says plainly what is wrong with the file when it starts.

## 2. Bake the map

```sh
echo "CITY=lisbon" >> .env      # or put CITY=lisbon in front of each command
npm run bake
```

This needs [uv](https://docs.astral.sh/uv/), 1 to 2 GB of disk and about 4 GB of memory, and takes 5 to 15 minutes. With [Rust](https://rustup.rs) installed, a large extract is read several times faster. It builds
buildings, terrain, water, streets, trees and street lamps from OpenStreetMap, Overture Maps and open elevation tiles, into
`web/public/city/`. Where a building's height is not recorded it is estimated from the kind of building, so towers that
OpenStreetMap and Overture have no height for come out too short. Seattle's 35 by 38 km took about ten minutes, most of it
reading the state's OpenStreetMap file.

If you already have another city's tiles there (Boston's, from `tools/get-city.sh`), the bake stops and tells you. Move them, or
set `TILES_DIR` to another folder.

Three optional files make the bake better. Add them when you want to, and bake again:

| File | What it adds |
|---|---|
| `bake.json` → `"gtfs": [addresses]` | Transit lines drawn on the map, from each agency's static GTFS zip. Vehicles then follow them. |
| `bake.json` → `"landmarks": [[regex, style, tint]]` | Materials for named buildings. Styles: wood, brick, brownstone, stone, concrete, glass, industrial, civic, structure, modern. Tints: 0 none, 1 gilded dome, 2 mirror glass, 3 white steeple, 4 white shells with a glass south front, 5 ballpark green, 6 lit sign, 7 no windows, 8 tall arched windows, 9 white structure. |
| `bake.json` → `"lamps": {}` | Street lights by kind: see "Street lights" below. Without it every lamp is the same warm one. |
| `areas.geojson` | Named neighborhoods as polygons with a `name`. They label the map and mark where streets are lit and built up. `bake.json` → `"dense"` can limit that to some of them. Without the file, the 2.5 km about the centre is one area named after the city. |

### Street lights

`shared/lamps.json` lists the kinds of light a city can use: post-top lamps, warm and neutral white LEDs for streets, avenues and highways,
high masts over freeway junctions, older sodium lamps, parking lots and farmyards. Each has a colour, a height, a reach, a strength, `open` if its bulb shows from above, and the
source it was taken from; some are marked as estimates. Add a kind at the end of the list, as tiles keep its number.

On fast computers the lamps around the view light the ground, walls and trees in their own colours, trees shade it behind them
(`web/src/engine/lightmap.ts`), and near lamps stand on posts. Slower ones show plain pools of light. Which houses have a light on outside, and when
it goes off, is assumed.

Lamps mapped in OpenStreetMap keep their places and take a kind from the road they stand by. `"lamps"` in `bake.json` says which kind,
and fills in where nobody has mapped any. An empty `{}` takes the usual values. `highway`, `main`, `collector` and `local` can each have:

| Setting | What it does |
|---|---|
| `type` | The kind of light, by its `id` |
| `every` | Metres between lamps that are filled in |
| `share` | How many of the streets are lit, 0 to 1. Settled for a whole street at once, not lamp by lamp |
| `pattern` | `"corners"` for a place that lights only its junctions, `"none"` for one that lights nothing |
| `old`, `oldType` | How much still has an older kind of light, 0 to 1, and which (sodium, unless you say) |
| `crossings` | On `main`: how many country crossings of larger roads have a light, 0 to 1 |
| `ramps` | On `highway`: the same for country ramps |

`"yards"` (0 to 1) puts a light at that share of the farmsteads. `"places"` is a list of exceptions, each with `names` (from `areas.geojson`),
a `state`, or both, and any of the above. Roads with few buildings around stay dark, as does any road tagged `lit=no`. High masts stand
where two freeways cross. What is filled in is a guess made by rule, and comes out the same at every bake. Compare the result with a night
picture from space, such as NASA's Black Marble, and check with `python tools/bake/test_lamps.py` after changing the rules.
If your tiles have had more done to them since the bake, such as surveyed trees, `tools/bake/relight.py OLD NEW OUT` puts only the new lights into them.

A city baked with these rules has `"lamps": true` in its `meta.json`. Roads seen close are then lit by the lamps' own pools, and the pattern of light
painted along roads stays only on bridges and in views from far away.

A place with an official 3D model or LiDAR can have its own recipe instead, as `cities/<id>/bake.sh`; Boston's is the example.

## 3. Run it

```sh
npm run dev          # http://localhost:5173
```

With nothing but `city.json`, these feeds are already running, because they work anywhere:

| Feed | What you see |
|---|---|
| Aircraft | Planes around the city, with routes, and runway use at your airport |
| Ships | Vessels in your sea area |
| Weather | The sky, cloud, rain and snow follow a weather model for your centre |
| Sky | Sun, Moon, planets, satellites overhead, space station passes |
| Earthquakes | Within 400 km, and large ones anywhere |
| Wildlife | iNaturalist sightings from the last two days |

History is kept in `data/`. It belongs to one city: the server refuses to start on another city's history, and tells you to set `DATA_DIR`.

## 4. Add transit

If an agency publishes GTFS-realtime vehicle positions, it needs no code. Add it to `city.json`:

```json
"transit": [
  { "id": "kcm", "name": "King County Metro",
    "vehicles": "https://s3.amazonaws.com/kcm-alerts-realtime-prod/vehiclepositions.pb",
    "gtfs": "https://metro.kingcounty.gov/GTFS/google_transit.zip" }
]
```

A feed behind an API key adds `"key": { "env": "MY_AGENCY_KEY" }` (with `header` and `prefix` if it is not a plain
`Authorization` header) and puts the key in `.env`. `"history": false` keeps a feed out of the database
([ADAPTERS.md](ADAPTERS.md#sources-without-history)).

`vehicles` is the positions feed and `gtfs` is the agency's static GTFS zip, used for route names, colours and kinds. The feed is
named `transit-kcm`, and needs a source record of that name (next section). Put the same zip under `"gtfs"` in `bake.json` and
bake again, and trains run on their own lines. [The Mobility Database](https://mobilitydatabase.org/) lists feeds by place.

Check it against the real service before you start the server:

```sh
npm run probe -- '^transit-' 10
```

## 5. Add local feeds

Everything else that makes the place itself is a feed you write: one small file under `cities/<id>/adapters/`, picked up
automatically. [`cities/seattle/adapters/water/tide.ts`](../cities/seattle/adapters/water/tide.ts) is a whole one in 25 lines:
it reads the tide gauge on the waterfront, and the harbor in the scene rises and falls with it.

[ADAPTERS.md](ADAPTERS.md) has the contract and the rules. Three of them matter from the first day:

- **Every feed has a source record** in `cities/<id>/registry/*.json`: who publishes it, under what terms, how often, and what
  you saw when you tested it. `npm test` fails without one, and `npm run registry` writes your `DATA_SOURCES.md` from them.
- **Read the terms.** Record a source you may not use as `restricted` and move on. The default aircraft feed is for personal,
  non-commercial use (`air.provider` in `city.json` or `AIRCRAFT_PROVIDER` chooses another, see `.env.example`), and the OpenStreetMap attribution has to stay visible.
- **Privacy is part of the design.** Nothing about a named person. No medical calls. Crime and fire only delayed and
  generalized. A feed that maps people to their homes does not belong in a living city.

A feed in your folder with the same name as an engine feed replaces it. Boston does this for the weather, with the station at
its airport in place of the model.

## 6. What the city notices

`cities/<id>/rules.ts` exports `RULES`: small functions that read across sources and say something true, such as a gale
warning that coincides with fallen-tree reports. A city without the file runs fine and notices nothing yet.
[Boston's](../cities/boston/rules.ts) is the example, and its tests are in `cities/boston/tests/`.

## 7. Words, pictures and tests

- **`city.json` → `places`, `labels`, `text`**: saved views, names on the water, the search hint, credits, and who runs it.
- **`boot.svg`**: the skyline drawn on the loading screen. Without it there is a plain horizon.
- **`static/media/`**: `poster.jpg`, `social.jpg` (1200×630, the link preview) and `preview.mp4`, shown where the 3D scene cannot run.
  `node tools/dev/social.mjs <still.png>` makes `social.jpg` from a screenshot, with your title and description on it.
- **Your own words.** `title` and `description` in `city.json` fill the page title, the search and link preview tags and the top of
  About, so write them for your place. `npm test` fails if two cities here share a description or one names another.
- **Your name and a signup**, both optional, in `city.json`:

  ```json
  "by": { "name": "Your Name", "url": "https://your.site", "links": [["GitHub", "https://github.com/your-name"]], "footer": true },
  "home": "https://your-city.example",
  "newsletter": { "action": "https://your.mail.service/subscribe", "label": "My newsletter: what it is about.", "tag": "living-your-city" }
  ```

  `by` shows as "by Your Name" under the title and in About. `newsletter` is a plain form in About and under the last stop of a
  tour: one field named `email`, a hidden `tag` if you give one, posted in a new tab. With `home` set, the form shows only at
  that address, so a copy of your folder published elsewhere does not carry your signup.
  `by.links` are further pages of yours, `[label, https address]`, shown after the name in both places. `by.footer` repeats the
  line in small type at the foot of the map.
- **Contributions.** `"contribute": true`, with `repo` set to your GitHub repository, adds "Help build this" to About: a line that
  welcomes pull requests, and links to the bug and feature forms in `.github/ISSUE_TEMPLATE`.
- **Feedback**, off unless you set it up. "Send feedback" in About and "Report a problem with this" on every card open a form, and
  each report becomes an issue in a GitHub repository you name, labelled `from:app`, `status:triage`, a `type:` and an `area:`.
  Use a private repository: people write personal things. It needs both halves, or nothing shows and the server takes no posts:
  - `"feedback": { "turnstile": "<site key>" }` in `city.json`, from a free [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) widget for your address
  - in the server's `.env`: `FEEDBACK_TURNSTILE_SECRET` (the same widget's secret), `FEEDBACK_GITHUB_REPO` (`owner/repository`) and
    `FEEDBACK_GITHUB_TOKEN` (a fine-grained token for that one repository, Issues read and write). Set `PUBLIC_URL` too: posts from any other address are refused.

  A report carries the words, the kind, an optional email address, the view, the item, the browser and the graphics setting. The
  visitor's network address is not stored, logged or passed on. A visitor can send three at once and then one every ten minutes, and
  the whole site thirty an hour.
- **Small print.** `text.privacy` and `text.terms`, both https addresses, are linked at the end of About when set. A `featured` entry
  that is paid for takes `"sponsored": true`, which marks its links `rel="sponsored"` for search engines.
- **The credit.** Every city says "Part of Living World" under its title, linked to the globe at https://world.pja.fyi, and
  About adds "Built on Living Boston". Please keep it: it is how people find the other places. `"credit": false` in `city.json`
  takes it away.
- **`tests/`**: what must stay true of your city. `npm test` runs the engine's tests and yours.

## 8. Put it online

[DEPLOY.md](DEPLOY.md) is the same for every city. Set `CITY` and `COMPOSE_PROJECT_NAME` (for example `living-seattle`) in the
server's `.env`. `tools/pack-city.sh` packs your tiles into one file and pins its checksum in `cities/<id>/tiles.env`; publish the
file (a GitHub release works) and put its address there as `CITY_URL`, so others can fetch your tiles without baking.

Then add your city to [Living World](https://world.pja.fyi): send a pull request or open an issue on
[its list](https://github.com/RealMithrandir/living-world#add-a-city). You can show your own name and link there.

## 9. Layers beside the tiles (optional)

Six small layers can sit beside a city's tiles. The engine shows whichever exist, and none is required. Boston makes all
six in the last steps of its bake; copy and adapt its scripts.

| Layer | Files | What the engine does | Boston's script |
|---|---|---|---|
| Building records | `r/meta.json`, `r/<tx>_<ty>.json.gz` | Shows the record on a building's card | `cities/boston/bake/records.py` |
| Overlays | `o/meta.json`, `o/<id>.json.gz` | Adds a layer for each: lines and dots drawn over the city | `cities/boston/bake/overlays.py` |
| Maps of the past | `past/maps.json` | Lists them in the time panel and relays their tiles from their makers | `cities/boston/bake/pastmaps.py` |
| The city to come | `future/meta.json`, `future/mesh.bin.gz` | Shows approved and rising buildings from a switch in the time panel | `cities/boston/bake/future.py` |
| Tours | `tours/tours.json` | Lists them in the places panel; flies stop to stop with text, picture and narration | `cities/boston/bake/tours.py` (needs a free key) |
| Years | `years/meta.json`, `years/<kind>/<tx>_<ty>.bin.gz` | A slider in the time panel shows the city as it stood in a year | `cities/boston/bake/years.ts` (needs the records) |

The formats are described at the top of `web/src/live/records.ts`, `overlays.ts`, `pastmaps.ts`, `future.ts` and `tours.ts`. Each layer has its own
version, so it can be rebuilt and deployed without touching the tiles; `deploy/push.sh` sends what changed. The letters
`b f g l m t` are taken by the tiles themselves.

## Staying up to date

If your fork only adds `cities/<id>/`, it never conflicts with the engine:

```sh
git remote add upstream https://github.com/RealMithrandir/living-boston
git pull upstream main
```

A fix to a worldwide feed, or a new feature in the renderer, reaches your city on that pull. Two things can ask something of you,
and both are announced in the release notes: a new version of `city.json` (the `"v"` field, checked at startup), and a change
to the tile format, which means baking again.

## Sending changes back

Your city stays in your fork. What every city can use is welcome here as a pull request: a fix to the engine, a feed that works
anywhere, a setting in `city.json` that saves the next city an edit. [CONTRIBUTING.md](../CONTRIBUTING.md) has the short list of
what a pull request needs.

If you find you have to edit an engine file to make your city work, that is a gap in the engine. Open an issue, or send the
change, so the next city does not have to. Keeping such edits in small commits of their own, apart from your city's, makes them
easy to send and keeps `git pull upstream main` quiet.

## If you forked before 5 December 2026

Until then Boston was written into the engine, and a fork changed those files in place. They have moved, so a plain
`git pull upstream main` conflicts in every one you touched. It is easier to start from the new layout and carry your city over:

```sh
git remote add upstream https://github.com/RealMithrandir/living-boston
git fetch upstream
git checkout -b city upstream/main            # your old work stays on main
npm run new-city -- lisbon "Lisbon" 38.72 -9.14
```

Then bring over what is yours. `git show main:<path>` prints a file as your fork had it.

| What you changed | Where it goes now |
|---|---|
| `CENTER` and `BOUNDS` in `shared/model.ts`, the same numbers in `tools/bake/geo.py` | `cities/<id>/city.json` |
| Names, opening view, places and labels in `web/index.html` and `web/src/` | `city.json` (`title`, `view`, `places`, `labels`, `text`) |
| A local feed in `server/src/adapters/` | `cities/<id>/adapters/`, in the same subfolder. Imports of `'../../core/…'` become `'../../../../server/src/core/…'` |
| Its record in `registry/` | `cities/<id>/registry/` |
| Rules in `server/src/intel/rules.ts` | `cities/<id>/rules.ts`, exporting `RULES` |
| Your own bake steps in `tools/bake.sh` | `cities/<id>/bake.sh`, or none: the worldwide bake may now do the job |
| `deploy/city.env` | `cities/<id>/tiles.env` |
| Pictures in `web/static/media/` | `cities/<id>/static/media/` |

Three more things changed:

- **Worldwide feeds need no copy.** Aircraft, ships, weather, satellites, earthquakes and wildlife read your `city.json`. If you
  only changed their coordinates, drop your version. Transit that publishes GTFS-realtime is an entry in `city.json` (step 4).
- **The time helpers were renamed.** `bostonTime`, `bostonDate` and `bostonOffsetMs` are `localTime`, `localDate` and `localOffsetMs`,
  and follow the `tz` in `city.json`.
- **Tiles now say which city they are.** Tiles baked before the split do not, and are taken for Boston's, so the server and
  the bake refuse them under another name. Bake again into an empty folder, or mark the ones you have as yours:

  ```sh
  node -e 'const fs=require("fs"),f="web/public/city/meta.json",m=JSON.parse(fs.readFileSync(f));m.city="lisbon";fs.writeFileSync(f,JSON.stringify(m))'
  ```

If you changed the engine itself (the renderer, the server core), this shows those changes since you last pulled:

```sh
git diff $(git merge-base main upstream/main) main -- web/src server/src/core shared
```

Apply the ones you still want, and send the ones every city could use as pull requests.

Check it with `CITY=<id> npm test` and `CITY=<id> npm run dev`, then make this branch your main.

**A server you already run** keeps its folder and its history if you deploy as before with two additions: `CITY=<id>` in `.env`,
and `DIR=/opt/living-boston deploy/push.sh …` (or wherever it is; the script now defaults to `/opt/living-<id>`). Leave
`COMPOSE_PROJECT_NAME` unset there, since a new name starts new containers and an empty history beside the old ones. The script
removes the files that moved.

## What is not generic yet

- **Features of your own.** A city can add feeds, rules, words and pictures, but not its own server routes or panels.
- **Country-wide feeds.** Weather alerts, tide predictions and river gauges are still inside Boston's folder, written for the United States.
- **Seasons of other kinds.** `seasons` in `city.json` gives Boston's calendar, the same six months on, or none. A place with a wet
  and a dry season, or leaves that turn at other dates, has no calendar of its own yet, and the time panel offers the Snow and
  Autumn previews everywhere.
- **English, and Boston's habits.** The interface is in English, temperatures in Fahrenheit, cars on the right.
- **Replayed transit.** Playback draws past vehicles on their lines using Boston's route names.
- **Some of Boston's vocabulary.** The model still has Silver Line and Amtrak as kinds of vehicle, and cards know the Green Line's branches.
