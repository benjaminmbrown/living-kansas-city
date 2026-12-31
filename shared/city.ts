/**
 * The place this build shows. Everything that names it lives in cities/<id>/; the engine reads it here.
 * CITY=<id> picks the folder (boston when unset). The browser bundle and the tests get the file inlined by
 * Vite (`__CITY__`); the server reads it from disk.
 */
export interface Pose { x: number; z: number; dist: number; az: number; tilt: number }
export type RunwayPair = [a: string, alat: number, alon: number, b: string, blat: number, blon: number];
/** A featured business bar: at the top middle (default) or bottom middle. logo is a path to the city's own static file (svg or png). */
export interface Featured { name: string; /** the small label at the start, "Featured" when unset */ tag?: string; tagline?: string; logo?: string; url: string; chip?: string; cta?: { label: string; url: string }; at?: 'top' | 'bottom'; /** a paid placement: its links say so to search engines (rel="sponsored") */ sponsored?: boolean }
/** Who made a map that a layer shows, where to find them, and a line to go with it on every card. */
export interface MapCredit { from: string; url: string; note?: string }
/** Something to look up elsewhere; see `text.official`. */
export interface Official { name: string; words: string[]; say: string; links: [string, string][] }
export interface City {
  /** format of this file; the engine refuses one it does not know */
  v: 1;
  /** folder name: lowercase letters, digits and hyphens */
  id: string;
  /** "Boston" */
  name: string;
  /** "Living Boston" */
  title: string;
  /** the wider area in words, "Greater Boston" */
  region: string;
  description: string;
  /** IANA time zone the city keeps */
  tz: string;
  /** origin of the local metric frame: x east and z south of here, in metres */
  center: { lat: number; lon: number };
  /** what is baked and what feeds are clipped to */
  bounds: { south: number; west: number; north: number; east: number };
  /** where ships are followed: [south, west, north, east]. Left out, the bounds are used. */
  sea?: [number, number, number, number];
  /** where aircraft are asked for: a point and a radius in nautical miles. Left out, the centre and 40. `provider` says whom to
   * ask (adsb.fi when left out); AIRCRAFT_PROVIDER in the environment goes before it. */
  air?: { lat: number; lon: number; nm: number; provider?: 'adsb.fi' | 'adsb.lol' | 'flyitalyadsb' };
  /** the main airport, for runway use and for telling an arrival from an overflight */
  airport?: {
    icao: string; iata: string; name: string; lat: number; lon: number;
    /** height drawn for aircraft on the ground here, metres */
    groundM?: number;
    /** GPS height minus sea-level height here (geoid undulation), metres */
    geoidM?: number;
    /** threshold coordinates of each runway's two ends (OurAirports publishes them) */
    runways?: RunwayPair[];
  };
  /**
   * Transit agencies that publish GTFS-realtime vehicle positions. Each becomes a feed named transit-<id>, with no code:
   * the engine reads `vehicles` every 15 seconds and `gtfs` (the agency's static GTFS zip) once a day for route names.
   * Each needs a source record of that name in the city's registry. `key` is for a feed that needs an API key: `env` names the variable in .env that holds it, `header` the
   * request header it goes in (default "Authorization") and `prefix` anything written before it, such as "Bearer ". The key itself never
   * goes in city.json. Until the variable is set, the feed stays dormant. `history: false` keeps a feed's vehicles live only:
   * they are never written to the database, so they are not in playback. `inService: true` leaves out vehicles that report no
   * route, such as buses parked at the garage. `routes` names routes the agency's GTFS leaves out, by route id; `type` is the
   * GTFS route_type (0 is a tram).
   */
  transit?: { id: string; name: string; vehicles: string; gtfs?: string; key?: { env: string; header?: string; prefix?: string }; history?: boolean; inService?: boolean; routes?: Record<string, { name: string; short?: string; type?: number; color?: string }> }[];
  /**
   * How leaves and grass follow the year. "north" is a northern temperate city, tuned on Boston, and is what a city gets
   * when this is left out. "south" is the same calendar six months on. "evergreen" has no seasons: trees stay in leaf and
   * grass stays green.
   */
  seasons?: 'north' | 'south' | 'evergreen';
  /**
   * What grows in the fields around the city, for tiles that tools/bake/farms.py has been over. Up to eight crops; their order is their number
   * in the tiles, so add new ones at the end. `plant` and `harvest` are the first and last day (month-day) of the weeks in which most
   * of it is planted and cut, as the farm service of the region gives them: each field gets days of its own between them. `height` is
   * metres when grown, `ripe` its colour before harvest.
   */
  farms?: { crops: { id: string; name: string; plant: [string, string]; harvest: [string, string]; height: number; ripe: string }[] };
  /** how numbers and times are written: "us" (the default) is °F, mph, feet and a 12-hour clock with the month first;
   * "metric" is °C, km/h, metres and a 24-hour clock with the day first. The words stay English either way. */
  units?: 'us' | 'metric';
  /**
   * Layers of the city's own, for feeds in its folder that no engine layer fits (featured places, say). Each shows the entities
   * of the given `kinds` whose source matches `sources` (a regular expression), with an engine icon or one from `icons`. They are
   * listed in the Layers panel under `group`, and are tried before the engine's layers.
   */
  /** which layers start switched on: "all", or ids to switch on or off. A visitor's own choices still win. */
  layersOn?: 'all' | Record<string, boolean>;
  /** layer ids that are off whenever the page opens, even for a visitor who had them on: those that cover the city, such as clouds */
  layersOffAtStart?: string[];
  /** What is left as the plain map draws it although this city has more on file: how the names of places in `stands`, `monuments` and `listings` begin, the settings `rides`, `zoo` and `raceway`, ids of `layers`, ids of sources (which are then not read), and kinds of `furniture`. */
  plain?: string[];
  /** a featured business in a bar at the top middle: logo is a path to the city's own static file (svg or png) */
  featured?: Featured | Featured[];
  /** wildlife sightings window: days back (2 when unset) and at most this many sightings (1500), newest first */
  wildlife?: { days?: number; max?: number };
  /** allow live audio streams (radio) from any https host; off, media plays only from this site */
  streams?: boolean;
  layers?: { id: string; name: string; group: 'Moving' | 'Harbor & sky' | 'Streets' | 'City life' | 'Nature' | 'Play' | 'Under the city' | 'World' | 'Infrastructure' | 'Boundaries & stats' | 'Fun'; on?: boolean; kinds: string[]; sources: string; icon: string; color: string; far?: number; /** marker size in pixels (the engine default is 9.5) */ size?: number; /** solid discs in the layer colour, as live items are drawn */ filled?: boolean; /** lines (`path`, `paths`) show only when pointed at or picked */ quiet?: boolean; /** only items whose props match these regular expressions (prop name to pattern), so one layer can gather a topic from many sources */ where?: Record<string, string> }[];
  /** Icons of the city's own: name to an SVG path drawn as a stroke on a 24 by 24 grid, as the engine's icons are. */
  icons?: Record<string, string>;
  /**
   * The first view. `from` is where the camera starts while the city loads (straight down from high above, say), and `flySeconds` how
   * long it takes to reach `open` from there. Left out, it starts a little farther out and to one side, and flies for 7 seconds.
   */
  view: { open: Pose; openPhone?: Pose; from?: Partial<Pose>; flySeconds?: number };
  /**
   * Visit analytics, off unless set. `umami` is a cookieless counter (its script address and website id) and loads for everyone.
   * `ga4` is a Google Analytics 4 measurement id; it loads only after a visitor accepts, never with Global Privacy Control, and
   * with Google signals and ad personalisation off. The page's security policy admits only the hosts these need.
   * What is counted is listed in web/src/ui/counted.ts and explained in docs/COUNTING.md. `visits` adds how a visit went (time to
   * open, smoothness, length of stay, why the map could not open): say so on the city's privacy page before turning it on.
   */
  analytics?: { umami?: { script: string; website: string; visits?: boolean; /** names of public places whose cards are opened */ places?: boolean; /** words of searches that find nothing */ searches?: boolean }; ga4?: string };
  /** saved views offered under Places */
  places?: [string, Partial<Pose>][];
  /** What the full screen tour circles, one after another: `dist` metres away, `tilt` degrees down, looking at a point `up` metres over the ground, such as halfway up a tower. `day` leaves it out after dark. Without this the tour goes to `places`. */
  showcase?: { name: string; lat: number; lon: number; dist: number; tilt: number; up?: number; day?: boolean }[];
  /** a folder among the static files holding rivers and creeks to draw, letter and click, see web/src/live/waters.ts */
  waters?: string;
  /** a folder among the static files holding golf courses hole by hole, see web/src/live/golf.ts; shown with the layer named "golf" */
  golf?: string;
  /** a folder among the static files holding building records, when they are not beside the tiles as /city/r; see web/src/live/records.ts */
  records?: string;
  /** lists the trees as a layer, so that a visitor can switch them off */
  treeLayer?: boolean;
  /** `true` starts every section of the layers panel closed. What a visitor opens stays open for them. */
  layersFolded?: boolean;
  /** holiday lights on some of the houses after dark, by season (see web/src/engine/decor.ts): the layer's `name`; `from` and `to`, both included, as "MM-DD" or "thanksgiving"; the `share` of the houses with lights;
   * `sets` of up to four colours, of which a house keeps to one; and `all`, places `r` metres around where every building is lit until 3 in the morning, in the first place's `colors`, mixed on the low ones and one to a tower, and which may have their own `from` and `to`. The first season that fits the day counts. */
  decorations?: { name: string; from: string; to: string; share: number; /** how many of the trees beside a lit house are lit too, 0 to 1 */ trees?: number; /** the rides of a theme park are strung with them too */ rides?: boolean; sets: string[][]; all?: { lat: number; lon: number; r: number; from?: string; to?: string; colors: string[] }[] }[];
  /** outlines to switch on and click, such as tax districts: a file among the static files, or several shown as one layer (see web/src/live/districts.ts), and the layer's name */
  districts?: { file: string | string[]; name: string };
  /** more outlines of the same form, each a layer of its own, such as school areas. `word` says what one is ("Elementary school area"). Shown together, one card names all that a spot lies in. A `quiet` one is on from the start but draws only the place pointed at, with its name by the pointer, or all of them once highlighted; its file may give a place `areas`, [button, outline layer, id][], which its card offers to show, a `label`, [latitude, longitude], where its name is written on the map, a `word` for what it is when the layer's does not fit, and `unnamed: true` to keep it out of the search */
  outlines?: { id: string; name: string; word: string; file: string; color: string; quiet?: boolean; credit: MapCredit }[];
  /** maps of kinds laid over the ground, such as zoning, from a static file or from a source on the server (`file` "/api/maps/<id>"); one shows at a time (see web/src/live/areas.ts, which says what the files hold). `word` goes before the kind on a card */
  areas?: { id: string; name: string; word: string; file: string; credit: MapCredit; /** speaks of the ground around, never of one building: left off buildings' cards */ ground?: boolean }[];
  /** Tall lattice towers to draw, such as a broadcast tower, which no footprint gives (see web/src/live/towers.ts). Metres throughout: `height` to
   * the tip with its `antenna`, `base` the width at the foot, `taper` the height at which the straight sides would meet, `top` the least width;
   * `platforms` heights with a deck; `masts` slim ones beside it as [east, north, height]. `paint` is the steel's colour and `flood` that
   * of the floodlight after dark; `gear` what is bolted on, as [height, corner 0 to 3, length]; `beacons` the warning lights, at the tip and at each of `levels`: red
   * at night `perMinute` times a minute, or with `white` strobes 40 times a minute, by `day` (then red at night) or `always`; `guys` the wires of a slim one, as [bearing, metres
   * out to the anchor, heights they hold]; `crown` the points of a frame on top, each with an antenna, as [east, north, height of its tip]; `lamps` heights with
   * steady white work lights. `id` tells apart towers whose names are not their own; `turn` degrees clockwise from square to north; `bands` how many bands of paint, and the colour of every
   * second one; `arms` those of a power line's tower, as [height, reach]; `beacons.side` heights with small red lamps. `rows` are the card's, `asOf` the day they were checked. */
  towers?: { id?: string; /** only its warning lights: what carries them is drawn by something else, as a chimney is */ bare?: boolean; turn?: number; bands?: [number, string]; arms?: [number, number][]; name: string; kind: string; lat: number; lon: number; height: number; antenna: number; base: number; taper?: number; top?: number; platforms?: number[]; masts?: [number, number, number][]; paint: string; flood?: string; gear?: [number, number, number][]; beacons?: { levels: number[]; side?: number[]; perMinute: number; white?: 'day' | 'always' }; guys?: [number, number, number[]][]; crown?: [number, number, number][]; lamps?: number[]; rows: [string, string][]; asOf: string; more?: string }[];
  /** a file among the static files with more of them, { towers: [...] }, for a city with many; those of 305 m (1,000 ft) or more are labelled from afar */
  moreTowers?: string;
  /** how much light there is on a clear night away from the lamps, against the usual 1: less makes darker nights */
  night?: number;
  /** A file among the static files with made-up freight trains on the city's real track (see web/src/live/trains.ts and cities/kansas-city/bake/trains.py). */
  trains?: string;
  /** A file among the static files with the signs, lights and gates of railroad crossings, made by tools/bake/railroad.py. Needs `trains`, whose trains close them. */
  railCrossings?: string;
  /** A file among the static files with where made-up boats can go on the city's lakes and rivers (see web/src/live/boats.ts), made by tools/bake/boats.py. */
  boats?: string;
  /** A file among the static files with where made-up machines and crews stand on the city's building sites (see web/src/live/sites.ts), made by tools/bake/sites.py together with a file for "outlines", which gives each site its card. */
  sites?: string;
  /** The same for made-up parked planes, ramp vehicles and crews on the city's airports, made by tools/bake/airports.py. */
  airports?: string;
  /** The same for the vehicles of police, fire and other services at their real stations and yards, made by tools/bake/fleets.py. */
  fleets?: string;
  /** Made-up garbage trucks on real streets (the folder that tools/bake/rounds.py fills) and crews at real landfills, transfer stations and recycling yards (the file of tools/bake/waste.py). */
  waste?: { rounds?: string; sites?: string };
  /** Land without a use on the map, and land with homes on it, is mown grass that follows the seasons, as it is where it rains enough. Without it, that land is drawn plain. */
  lawns?: boolean;
  /** The index.json of a folder among the static files with the driveways of homes that OpenStreetMap has, made by tools/bake/driveways.py. Cars stand in some of them; needs `stalls`. */
  driveways?: string;
  /** Paints stalls in car parks and gives each lot one of a few surfaces; see docs/NEW_CITY.md */
  stalls?: boolean;
  /** Draws train tracks as a bed of ballast, ties and steel rails (web/src/engine/tracks.ts) and not as a plain strip */
  tracks?: boolean;
  /** true to light the day as photographs from the air have it: a nearly white sun, darker and cooler grass and leaves, and sunlit concrete near white */
  daylight?: boolean;
  /** Draws building sites as worked earth with tracks, gravel, puddles and leftover grass, in place of one plain color; see docs/NEW_CITY.md */
  earthworks?: boolean;
  /** Sets sidewalks back from the road, but not within `flush`: rows of longitude, latitude and radius in metres; see docs/NEW_CITY.md */
  sidewalks?: { flush?: [number, number, number][] };
  /** A file among the static files with the open tanks and basins of water and sewage works, made by tools/bake/works.py; see docs/NEW_CITY.md */
  works?: string;
  /** A folder among the static files with the crossings for people on foot, made by tools/bake/crossings.py; see docs/NEW_CITY.md */
  crossings?: string;
  /** "pavers" lays red pavers and a planted bed at roundabouts; see docs/NEW_CITY.md */
  roundabouts?: 'pavers';
  /** With "lawns": a folder among the static files with the real outlines of lots; see docs/NEW_CITY.md */
  lots?: string;
  /** With "lots": the name of a layer that draws their edges as lines, such as "Property lines (Platte County, MO)". Off until a visitor switches it on. */
  lotLines?: string;
  /** A file among the static files with where made-up cattle, horses, bison and elk graze on the pastures around the city (see web/src/live/herds.ts), made by tools/bake/herds.py. */
  herds?: string;
  /** A file among the static files with the fences of a zoo and its made-up animals and rides (see web/src/live/zoo.ts), made by tools/bake/zoo.py, or of a farm that people visit, by tools/bake/farmstead.py; or a list of such files. */
  zoo?: string | string[];
  /** A file among the static files with a theme park's coasters, railway, slides and rides (see web/src/live/rides.ts), made by tools/bake/rides.py. */
  rides?: string;
  /** A file among the static files with stadiums as a laser survey saw them (see web/src/live/stands.ts), made by tools/bake/stands.py. */
  stands?: string;
  /** A file among the static files with monuments of stone, fluted shafts and plain halls, that a person writes (see web/src/live/monuments.ts). */
  monuments?: string;
  /** The color of lakes, ponds, creeks and rivers seen from above, such as "#36402f". Left out, they are a clear blue-green. */
  lakeColor?: string;
  /** The colour of creeks and rivers drawn as lines, where it is not that of lakes. It needs lakeColor. */
  creekColor?: string;
  /** A picture among the static files with the colour of each lake and river, made by tools/bake/silt.py, and where it lies: its north-west corner in metres (x, z), how wide and how high. Waters it leaves clear have `lakeColor`, which it needs. */
  silt?: { url: string; box: [number, number, number, number] };
  /** A file among the static files with the fences, docks, open shelters and playgrounds of the parks (see web/src/live/parkland.ts), made by tools/bake/parkland.py. */
  parkland?: string;
  /** A file among the static files with benches, picnic tables, racks, hydrants and the like (see web/src/live/furniture.ts), made by tools/bake/furniture.py. Drawn with the layer of `parkland`, which it needs. */
  furniture?: string;
  /** The index.json of a folder among the static files with the fences, walls, hedges, guard rails and cliffs outside the parks, made by tools/bake/barriers.py. Drawn with the layer of `parkland`, which it needs. */
  barriers?: string;
  /** The index.json of a folder among the static files with flowerbeds and garden plots, made by tools/bake/beds.py. Drawn with the layer of `parkland`, which it needs. */
  beds?: string;
  /** The index.json of a folder among the static files with headstones, made by tools/bake/graves.py. Drawn with the layer of `parkland`, which it needs. */
  graves?: string;
  /** A file among the static files with the stone on the water side of dams, made by tools/bake/riprap.py from an aerial picture. Part of the ground, so in no layer. */
  riprap?: string;
  /** The index.json of a folder among the static files with bus stops, bollards, gates and other things of the street, made by tools/bake/roadside.py. Drawn with the layer of `parkland`, which it needs. */
  roadside?: string;
  /** A file among the static files with fountains (see web/src/live/fountains.ts), made by tools/bake/fountains.py. */
  fountains?: string;
  /** A file among the static files with where made-up people walk, go in and mow (see web/src/live/people.ts), made by tools/bake/people.py. With `parkland` and `pitches` they also play there. */
  people?: string;
  /** A file among the static files with how sports fields and courts lie, for their lines, nets, hoops, goals and fences (see web/src/live/pitches.ts), made by tools/bake/pitches.py. */
  pitches?: string;
  /** A file among the static files with traffic signals, stop, yield and speed limit signs, made by tools/bake/signs.py. For places that drive on the right. */
  signs?: string;
  /** A file among the static files with overhead power lines and their towers and poles (see web/src/live/power.ts), made by tools/bake/power.py. */
  power?: string;
  /** A file among the static files with the train tracks in use, drawn as lines at every zoom (see web/src/live/network.ts), made by tools/bake/rails.py. */
  rails?: string;
  /** what quarries look like from the air, rock, green banks and ponds: the index.json of a folder among the static files, made by tools/bake/pits.py */
  pits?: string;
  /** how much of the ground is under trees, for its colour from afar: a picture among the static files and the box it covers, as tools/bake/canopy.py prints it */
  canopy?: { url: string; /** the same at half the size, for small phones */ small?: string; box: number[] };
  /** the light of the street lamps from afar at night: a picture and its box, as tools/bake/lampglow.py prints it */
  glow?: { url: string; box: number[] };
  /** numbered highways to show with their shields, highlight and click (tools/bake/routes.py) */
  highways?: string;
  /** A file among the static files with what is known of single places beyond the map data: looks of buildings, carports, trees, paving (see web/src/engine/listings.ts), made by tools/bake/listings.py. */
  listings?: string;
  /** A file among the static files with better shapes for tall buildings: setbacks and crowns, as tools/bake/masses.py cuts them from a laser survey. */
  masses?: string;
  /** Another with the roofs that stand on posts, which the tiles have as buildings with walls: canopies, carports, shelters (tools/bake/shelters.py). */
  shelters?: string;
  /** A file among the static files with the city's water towers, { tanks: [...] } (see web/src/live/tanks.ts). */
  tanks?: string;
  /** Another like it with silos, grain bins and storage tanks, which the tiles have as buildings with windows (tools/bake/vats.py). */
  vats?: string;
  /** a racetrack to draw, with a made-up race on it (see web/src/live/race.ts), marked as simulated: the middle of the racing surface as
   * [latitude, longitude] in the direction of racing, first point again at the end; its width in metres (18) and how many cars (26) */
  raceway?: { name: string; track: [number, number][]; width?: number; cars?: number };
  labels?: {
    /** what a card calls a named area (meta.hoods) that OpenStreetMap has no settlement for; without it the areas are neighborhoods */
    area?: string;
    /** names drawn on water and other open ground: [name, x, z, most kilometres of camera distance it shows at] */
    water?: [string, number, number, number][];
    /** squares worth a label, as a regular expression on the name */
    squares?: string;
    /** a folder among the city's static files with names of subdivisions and apartment complexes, shown close up ("/names"); the format is in web/src/live/names.ts */
    names?: string;
  };
  text?: {
    /** what the picture shown with a shared link (static/media/social.jpg, 1200 by 630) is of */
    picture?: string;
    searchHint?: string;
    /** The empty search box, when the usual "A place, route, flight, vessel or event" does not suit the city. */
    searchBox?: string;
    /** what moves here and what the scene follows, said in About after the description; Boston's words when left out */
    moving?: string;
    /** the first line of the welcome card, before "Click one to ride along"; Boston's words when left out */
    welcome?: string;
    /** what a visitor can do here, each a few bold words and a sentence. With it, a first visit opens a list in place of the welcome card, until the visitor asks not to see it again; About starts with the same list */
    can?: [string, string][];
    /** where building shapes come from, inside the core model and outside it */
    buildingCore?: string; buildingRest?: string;
    form?: string;
    /** the Sources paragraph: strings, and [label, address] pairs for links */
    credits?: (string | [string, string])[];
    /** who runs this, and what it is not */
    standing?: string;
    /** the local name of the bike share, and of any layer in the Layers panel by its id */
    bikeshare?: string; layers?: Record<string, string>;
    /** what a light rail vehicle is called on its card, when "Trolley" is not the local word */
    lightrail?: string;
    /** the address of the city's privacy policy, linked from the consent card */
    privacy?: string;
    /** the address of the city's terms of use; About links this and the privacy policy when they are set */
    terms?: string;
    /** Records that belong in the official place and are not copied onto the map, such as a state's registry of offenders: the filter of the layers finds them by `name` and `words`, and gives the links. */
    official?: Official[];
    /** short paragraphs for About, on what else this city has to find */
    more?: string[];
  };
  /** where the code is, for the About panel */
  repo?: string;
  /** true: About gains "Help build this", which welcomes pull requests to `repo` (on GitHub) and links to its bug and feature forms */
  contribute?: boolean;
  /** who made this city's site: shown as "by <name>" under the title and in About, linked when there is a `url` */
  /** who made this city's map; `also` adds links shown after the name, such as the maker's company */
  /** `links` are the maker's own pages as [label, https address], shown after the name; `footer` repeats the name and links at the foot of the map */
  by?: { name: string; url?: string; also?: { name: string; url: string }[]; links?: [string, string][]; footer?: boolean };
  /**
   * Feedback from the page: "Send feedback" in About and "Report a problem with this" on cards. `turnstile` is the site key (the public
   * one) of a Cloudflare Turnstile widget. It shows only when the server also has FEEDBACK_GITHUB_REPO, FEEDBACK_GITHUB_TOKEN and
   * FEEDBACK_TURNSTILE_SECRET, and each report becomes an issue in that repository.
   */
  feedback?: { turnstile: string };
  /** the address this city is published at. The signup form is shown only there (and on localhost), so a copy elsewhere does not carry it. */
  home?: string;
  /**
   * An email signup, shown in About and at the end of a tour. It is a plain form posted to `action` in a new tab, with one
   * field named `email` and, when `tag` is given, a hidden field named `tag`. `label` is the field's label, `note` a line
   * under it, and `credit` a [text, address] link to the service that sends the mail.
   */
  /** leave layers with nothing in them out of the Layers panel */
  hideEmptyLayers?: boolean;
  /** Other headings for the groups in the Layers panel, e.g. { "Harbor & sky": "Rivers & sky" }. */
  groupNames?: Record<string, string>;
  newsletter?: { action: string; label: string; tag?: string; note?: string; credit?: [string, string] };
  /** false takes away the engine's own credit: "Part of Living World" under the title and in About, and "Built on Living Boston" in About */
  credit?: boolean;
}

/** The engine's own credit, which every city shows in About unless its file says `"credit": false`. */
export const ENGINE = { title: 'Living Boston', repo: 'https://github.com/RealMithrandir/living-boston', world: ['Living World', 'https://world.pja.fyi'] as [string, string] };

declare const __CITY__: City | undefined;
// held in a name so the bundler does not take the paths below for assets to ship
const HERE = import.meta.url;

function read(): City {
  if (typeof __CITY__ !== 'undefined') return __CITY__;
  const p = (globalThis as any).process, fs = p?.getBuiltinModule?.('node:fs'), url = p?.getBuiltinModule?.('node:url');
  if (!fs || !url) throw new Error('The city file could not be read: this needs Node 20.19 or newer, or a Vite build.');
  const id = cityId(), f = url.fileURLToPath(new URL(`../cities/${id}/city.json`, HERE));
  if (!fs.existsSync(f)) throw new Error(`No city "${id}": ${f} is missing. Set CITY to a folder under cities/.`);
  return check(JSON.parse(fs.readFileSync(f, 'utf8')), id);
}

/** The folder under cities/ in use. */
export function cityId(): string {
  if (typeof __CITY__ !== 'undefined') return __CITY__.id;
  const p = (globalThis as any).process; let id = p?.env?.CITY;
  // the .env file is read later than this module, so look there for this one name
  if (!id) try { const fs = p?.getBuiltinModule?.('node:fs'), url = p?.getBuiltinModule?.('node:url'); id = /^\s*CITY\s*=\s*['"]?([a-z0-9-]+)/m.exec(fs.readFileSync(url.fileURLToPath(new URL('../.env', HERE)), 'utf8'))?.[1]; } catch { /* no .env */ }
  id ||= 'boston';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error(`CITY must be lowercase letters, digits and hyphens, not "${id}"`);
  return id;
}

/** Say plainly what is wrong with a city file. */
export function check(c: any, id: string): City {
  const bad = (m: string): never => { throw new Error(`cities/${id}/city.json: ${m}`); };
  if (!c || typeof c !== 'object') bad('must hold one JSON object');
  if (c.v !== 1) bad(`"v" is ${JSON.stringify(c.v)}; this engine reads version 1`);
  if (c.id !== id) bad(`"id" is ${JSON.stringify(c.id)} but the folder is "${id}"`);
  for (const k of ['name', 'title', 'region', 'description', 'tz']) if (typeof c[k] !== 'string' || !c[k]) bad(`"${k}" is required`);
  const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi;
  if (!num(c.center?.lat, -90, 90) || !num(c.center?.lon, -180, 180)) bad('"center" needs lat and lon');
  const b = c.bounds ?? {};
  if (!num(b.south, -90, 90) || !num(b.north, -90, 90) || !num(b.west, -180, 180) || !num(b.east, -180, 180) || b.south >= b.north || b.west >= b.east) bad('"bounds" needs south < north and west < east');
  if (c.center.lat < b.south || c.center.lat > b.north || c.center.lon < b.west || c.center.lon > b.east) bad('"center" must lie inside "bounds"');
  try { new Intl.DateTimeFormat('en', { timeZone: c.tz }); } catch { bad(`"tz" is not a time zone name: ${c.tz}`); }
  if (!c.view?.open || !['x', 'z', 'dist', 'az', 'tilt'].every((k) => typeof c.view.open[k] === 'number')) bad('"view.open" needs x, z, dist, az and tilt');
  if (c.view.from !== undefined && (typeof c.view.from !== 'object' || Object.entries(c.view.from).some(([k, v]) => !['x', 'z', 'dist', 'az', 'tilt'].includes(k) || typeof v !== 'number'))) bad('"view.from" takes numbers for x, z, dist, az and tilt');
  if (c.view.flySeconds !== undefined && !(c.view.flySeconds >= 0.5 && c.view.flySeconds <= 30)) bad('"view.flySeconds" is between 0.5 and 30');
  if (c.air?.provider !== undefined && !['adsb.fi', 'adsb.lol', 'flyitalyadsb'].includes(c.air.provider)) bad('"air.provider" is "adsb.fi", "adsb.lol" or "flyitalyadsb"');
  const web = (v: unknown) => { try { return typeof v === 'string' && new URL(v).protocol === 'https:'; } catch { return false; } };
  if (c.units !== undefined && c.units !== 'us' && c.units !== 'metric') bad('"units" is "us" or "metric"');
  if (c.icons !== undefined && (typeof c.icons !== 'object' || Object.entries(c.icons).some(([k, v]) => !/^[a-z][a-z0-9-]*$/.test(k) || typeof v !== 'string' || !/^[MLHVCSQTAZmlhvcsqtaz0-9 .,-]+$/.test(v as string))))
    bad('"icons" maps lowercase names to SVG path data (commands and numbers only)');
  const GROUPS = ['Moving', 'Harbor & sky', 'Streets', 'City life', 'Nature', 'Play', 'Under the city', 'World', 'Infrastructure', 'Boundaries & stats', 'Fun'];
  if (c.groupNames !== undefined && (typeof c.groupNames !== 'object' || c.groupNames === null || Array.isArray(c.groupNames) || Object.entries(c.groupNames).some(([k, v]) => !GROUPS.includes(k) || typeof v !== 'string' || !v)))
    bad('"groupNames" maps a layer group (' + GROUPS.join(', ') + ') to the heading to show');
  for (const k of ['outlines', 'areas'] as const) if (c[k] !== undefined) {
    if (!Array.isArray(c[k])) bad(`"${k}" is a list`);
    for (const o of c[k]) { for (const f of ['id', 'name', 'word', 'file']) if (typeof o?.[f] !== 'string' || !o[f]) bad(`each of "${k}" needs a "${f}"`); if (k === 'outlines' && !/^#[0-9a-f]{6}$/i.test(o.color)) bad('each of "outlines" needs a "color" like "#d07cf0"'); if (o.quiet !== undefined && typeof o.quiet !== 'boolean') bad('"quiet" is true or false'); if (!o.credit?.from || !/^https:/.test(o.credit.url ?? '')) bad(`each of "${k}" needs a "credit" with "from" and an https "url"`); }
  }
  if (c.layersOffAtStart !== undefined && (!Array.isArray(c.layersOffAtStart) || c.layersOffAtStart.some((v: unknown) => typeof v !== 'string' || !v))) bad('"layersOffAtStart" is a list of layer ids');
  if (c.layersOn !== undefined && c.layersOn !== 'all' && (typeof c.layersOn !== 'object' || c.layersOn === null || Array.isArray(c.layersOn) || Object.values(c.layersOn).some((v) => typeof v !== 'boolean')))
    bad('"layersOn" is "all" or an object of layer id to true or false');
  if (c.decorations !== undefined && (!Array.isArray(c.decorations) || c.decorations.some((d: any) => !d?.name || ![d.from, d.to].every((w) => w === 'thanksgiving' || /^\d\d-\d\d$/.test(w)) || !(d.share >= 0 && d.share <= 1) || (d.trees !== undefined && !(d.trees >= 0 && d.trees <= 1)) || (d.rides !== undefined && typeof d.rides !== 'boolean') || !d.sets?.length || !d.sets.every((s: any) => Array.isArray(s) && s.length)))) bad('"decorations" is a list of seasons with "name", "from", "to", "share" (0 to 1), "sets" of colours and perhaps "trees" (0 to 1)');
  if (c.showcase !== undefined && (!Array.isArray(c.showcase) || c.showcase.some((s: any) => typeof s?.name !== 'string' || !s.name || ![s.lat, s.lon].every(Number.isFinite) || !(s.dist >= 100 && s.dist <= 20000) || !(s.tilt >= 12 && s.tilt <= 80) || (s.up !== undefined && !(s.up >= 0 && s.up <= 1000)) || (s.day !== undefined && typeof s.day !== 'boolean')))) bad('"showcase" is a list of stops with "name", "lat", "lon", "dist" (100 to 20000), "tilt" (12 to 80) and perhaps "up" (metres) and "day"');
  if (c.layersFolded !== undefined && typeof c.layersFolded !== 'boolean') bad('"layersFolded" is true or false');
  if (c.treeLayer !== undefined && typeof c.treeLayer !== 'boolean') bad('"treeLayer" is true or false');
  if (c.streams !== undefined && typeof c.streams !== 'boolean') bad('"streams" is true or false');
  if (c.featured !== undefined && [c.featured].flat().some((f: any) => typeof f?.name !== 'string' || !f.name || !web(f.url) || (f.logo !== undefined && !/^\/[\w\/.-]+\.(svg|png)$/.test(f.logo)) || (f.cta !== undefined && (typeof f.cta?.label !== 'string' || !web(f.cta.url))) || (f.at !== undefined && f.at !== 'top' && f.at !== 'bottom') || (f.sponsored !== undefined && typeof f.sponsored !== 'boolean')))
    bad('"featured" needs a name and an https url; its logo is a local .svg or .png path, its cta a label and an https url, "sponsored" true or false');
  if (c.wildlife !== undefined && (typeof c.wildlife !== 'object' || c.wildlife === null || (c.wildlife.days !== undefined && !(Number.isInteger(c.wildlife.days) && c.wildlife.days >= 1 && c.wildlife.days <= 90)) || (c.wildlife.max !== undefined && !(Number.isInteger(c.wildlife.max) && c.wildlife.max >= 50 && c.wildlife.max <= 5000))))
    bad('"wildlife" takes days (1 to 90) and max (50 to 5000)');
  if (c.layers !== undefined && (!Array.isArray(c.layers) || c.layers.some((l: any) => !l || !/^[a-z][a-z0-9-]*$/.test(l.id) || typeof l.name !== 'string' || !GROUPS.includes(l.group) || !Array.isArray(l.kinds) || typeof l.sources !== 'string' || !/^#[0-9a-f]{6}$/i.test(l.color) || typeof l.icon !== 'string' || (l.far !== undefined && !(l.far > 0)) || (l.size !== undefined && !(l.size >= 4 && l.size <= 40)) || (l.filled !== undefined && typeof l.filled !== 'boolean') || (l.quiet !== undefined && typeof l.quiet !== 'boolean') || (l.where !== undefined && (typeof l.where !== 'object' || l.where === null || Object.values(l.where).some((v) => { try { new RegExp(v as string); return typeof v !== 'string'; } catch { return true; } }))) || (() => { try { new RegExp(l.sources); return false; } catch { return true; } })())))
    bad('each of "layers" needs an id (lowercase), a name, a group (' + GROUPS.join(', ') + '), kinds, a "sources" regular expression, an icon and a #rrggbb color');
  if (c.by !== undefined && (typeof c.by?.name !== 'string' || !c.by.name || (c.by.url !== undefined && !web(c.by.url)) || (c.by.also !== undefined && (!Array.isArray(c.by.also) || c.by.also.some((l: any) => !l || typeof l.name !== 'string' || !l.name || !web(l.url)))))) bad('"by" needs a name, and its "url" and each "also" link must be https addresses with a name');
  if (c.by?.links !== undefined && (!Array.isArray(c.by.links) || c.by.links.some((l: any) => !Array.isArray(l) || l.length !== 2 || typeof l[0] !== 'string' || !l[0].trim() || !web(l[1])))) bad('"by.links" is a list of [label, https address]');
  if (c.by?.footer !== undefined && typeof c.by.footer !== 'boolean') bad('"by.footer" is true or false');
  if (c.feedback !== undefined && !(typeof c.feedback?.turnstile === 'string' && /^[0-9a-zA-Z_-]{10,64}$/.test(c.feedback.turnstile))) bad('"feedback" needs "turnstile", the site key of a Cloudflare Turnstile widget');
  if (c.home !== undefined && !web(c.home)) bad('"home" must be an https address');
  if (c.repo !== undefined && !web(c.repo)) bad('"repo" must be an https address');
  if (c.contribute !== undefined && (typeof c.contribute !== 'boolean' || (c.contribute && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(c.repo ?? '')))) bad('"contribute" is true or false, and needs "repo" to be a GitHub repository');
  const an = c.analytics;
  if (an !== undefined && (typeof an !== 'object' || (an.umami !== undefined && (!web(an.umami?.script) || !/^[0-9a-f-]{36}$/i.test(an.umami?.website ?? '') || [an.umami.visits, an.umami.places, an.umami.searches].some((v) => v !== undefined && typeof v !== 'boolean'))) || (an.ga4 !== undefined && !/^G-[A-Z0-9]{6,12}$/.test(an.ga4))))
    bad('"analytics" takes umami: { script: https address, website: id } and ga4: "G-..."');
  if (c.labels?.names !== undefined && !/^(\/[a-z0-9-]+)+$/.test(c.labels.names)) bad('"labels.names" is a folder among the city\'s static files, such as "/names"');
  if (c.text?.privacy !== undefined && !web(c.text.privacy)) bad('"text.privacy" is an https address');
  for (const o of c.text?.official ?? []) if (!o?.name || !o.say || !Array.isArray(o.words) || !o.links?.length || !o.links.every((l: unknown) => Array.isArray(l) && l[0] && web(l[1]))) bad('each of "text.official" needs a "name", "words", a "say" and https "links"');
  if (c.text?.terms !== undefined && !web(c.text.terms)) bad('"text.terms" is an https address');
  const n = c.newsletter;
  if (n !== undefined && (!web(n?.action) || typeof n.label !== 'string' || !n.label || (n.tag !== undefined && !/^[a-z0-9-]+$/.test(n.tag)) || (n.credit !== undefined && !(Array.isArray(n.credit) && typeof n.credit[0] === 'string' && web(n.credit[1]))))) bad('"newsletter" needs an https "action" and a "label"; "tag" is lowercase letters, digits and hyphens; "credit" is [text, https address]');
  if (c.transit !== undefined && (!Array.isArray(c.transit) || c.transit.some((f: any) => !f || (f.history !== undefined && typeof f.history !== 'boolean') || (f.inService !== undefined && typeof f.inService !== 'boolean') || (f.routes !== undefined && (typeof f.routes !== 'object' || !f.routes || Object.values(f.routes).some((r: any) => typeof r?.name !== 'string' || !r.name))) || (f.key !== undefined && (typeof f.key?.env !== 'string' || !f.key.env || !web(f.vehicles))))))
    bad('each of "transit" takes history and inService: true or false; each of its "routes" needs a name; one with a "key" needs key.env and an https "vehicles" address');
  if (c.credit !== undefined && typeof c.credit !== 'boolean') bad('"credit" is true or false');
  const md = (d: unknown) => typeof d === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d), span = (s: any) => Array.isArray(s) && s.length === 2 && s.every(md);
  if (c.farms !== undefined && !(Array.isArray(c.farms?.crops) && c.farms.crops.length > 0 && c.farms.crops.length <= 8 && c.farms.crops.every((k: any) => /^[a-z][a-z0-9-]*$/.test(k?.id) && typeof k.name === 'string' && k.name && span(k.plant) && span(k.harvest) && k.height > 0 && k.height < 6 && /^#[0-9a-f]{6}$/i.test(k.ripe))))
    bad('"farms.crops" lists one to eight crops, each with an id, a name, plant and harvest as ["month-day", "month-day"], a height in metres and a #rrggbb "ripe" color');
  if (c.seasons !== undefined && !['north', 'south', 'evergreen'].includes(c.seasons)) bad('"seasons" is "north", "south" or "evergreen"');
  if (c.plain !== undefined && (!Array.isArray(c.plain) || c.plain.some((v: unknown) => typeof v !== 'string' || !v))) bad('"plain" is a list of names');
  if (!c.plain?.length) return c as City; const off = new Set<string>(c.plain), out = { ...c, ...(c.layers ? { layers: c.layers.filter((l: { id: string }) => !off.has(l.id)) } : {}) }; for (const k of ['rides', 'zoo', 'raceway']) if (off.has(k)) delete out[k];
  return out as City;
}
/** Whether a place is to be left as the plain map draws it (`plain`). */
export const isPlain = (name: string | undefined, c: Pick<City, 'plain'> = CITY) => !!name && !!c.plain?.some((p) => name.startsWith(p));

/** The pages About links to for the small print: those the city file names, and none otherwise. */
export const policies = (c: Pick<City, 'text'>): [string, string][] => ([['Privacy policy', c.text?.privacy], ['Terms of use', c.text?.terms]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]);
/** The repository's own issue forms, by file name in .github/ISSUE_TEMPLATE. */
export const issueForm = (repo: string, form: 'bug' | 'feature') => `${repo}/issues/new?template=${form}.yml`;
/** How a featured bar's links are marked. */
export const featuredRel = (f: Pick<Featured, 'sponsored'>) => (f.sponsored ? 'sponsored noopener' : 'noopener');

export const CITY: City = read();
