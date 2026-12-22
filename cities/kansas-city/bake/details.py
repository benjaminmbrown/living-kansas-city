"""What a community's card says, for the names on the map: its outline, town, homes, website and pictures.

    uv run cities/kansas-city/bake/details.py <shapes.json> <osm.json> <region.osm.pbf> <building.parquet>

shapes.json is the third output of names.ts and osm.json the output of names_osm.py, both from the same extract as the
names. building.parquet is the Overture buildings the map bake downloaded. Also reads web/public/city/places.json (the
neighborhoods lettered from the map's own tiles), and fetches Kansas City's neighborhood boundaries and registered
neighborhood associations. See NAMES.md.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "osmium", "pyarrow", "shapely"]
# ///
import datetime
import json
import math
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import osmium
import pyarrow.parquet as pq
import shapely
from shapely.geometry import MultiPolygon, Point, Polygon, shape
from shapely.ops import unary_union

BAKE = Path(__file__).parent
CITY = BAKE.parent
OUT = CITY / "static" / "names"
AGENT = {"User-Agent": "open-data-client/1.0"}
KCMO = "https://data.kcmo.org/resource"

C = json.loads((CITY / "city.json").read_text())["center"]
_p = math.radians(C["lat"])
M_LAT = 111132.954 - 559.822 * math.cos(2 * _p) + 1.175 * math.cos(4 * _p)  # shared/geo.ts
M_LON = 111412.84 * math.cos(_p) - 93.5 * math.cos(3 * _p) + 0.118 * math.cos(5 * _p)

# homes: a building classed as a dwelling, or one of no stated class whose footprint is a house's size
HOUSE = ["house", "detached", "semidetached_house", "terrace", "residential", "static_caravan", "bungalow"]
MIN_HOUSE, MAX_HOUSE = 70, 800  # square metres: under it are garages and sheds, over it shops, schools and halls
NOT_HOMES = ["garage", "garages", "shed", "carport", "roof", "shelter", "greenhouse", "hangar", "barn", "farm_auxiliary", "storage_tank",
             "parking", "service", "hut", "kiosk", "toilets", "stable", "silo", "cowshed", "boathouse", "guardhouse", "pavilion", "grandstand"]
MIN_COUNT = 8
MIN_DENSITY = {"Subdivision": 3.0, "Neighborhood": 3.0}  # houses a hectare; under it the footprints or the outline are not to be trusted
LOTS_LOW, LOTS_HIGH = 0.7, 1.2  # a house count this far from the county's lot count is not shown
OTHER_SHARE = 0.25  # a neighborhood with more of its big or non-residential buildings than this has homes this count would miss


def local(coords):
    return (coords - [C["lon"], C["lat"]]) * [M_LON, M_LAT]


def poly(rings, to_local=True):
    """Outer rings as [lon, lat] to one geometry in local metres, north positive."""
    parts = [shapely.make_valid(Polygon(r)) for r in rings if len(r) >= 4]
    g = unary_union(parts)
    return shapely.transform(g, local) if to_local else g


def polygons(g):
    if g.geom_type == "Polygon": return [g]
    return [p for q in getattr(g, "geoms", []) for p in polygons(q)]


def outline(g):
    """The rings the page draws, whole metres, without slivers."""
    out = []
    for p in polygons(g.simplify(5)):
        if p.area > 200: out.append([[round(x), round(y)] for x, y in p.exterior.coords])
    return out


def key(n: str) -> str:
    s = re.sub(r"['.]", "", n.lower().replace("&", " and "))
    s = re.sub(r"^ ?the ", "", re.sub(r"[^a-z0-9]+", " ", s))
    return re.sub(r" (?:subdivision|neighborhood|apartments?|apts?|apartment homes)$", "", s).strip()


ORG = re.compile(r"\s*,?\s*(?:historic district\s+)?(?:neighborhood|homes|home owners?|homeowners?|community)?\s*(?:neighborhood\s+)?(?:association|council)(?:,? inc\.?)?\s*(?:\(.*\))?$", re.I)


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as r:
        return json.load(r)


def web_address(v: str) -> list[str]:
    """The addresses a recorded value can mean, or none: only the scheme is ever supplied, never any other part."""
    v = (v or "").strip().split(";")[0].strip()
    if re.match(r"https?://", v, re.I): tries = [v]
    elif re.match(r"[\w-]+(\.[\w-]+)+(/|$)", v) and not v.lower().startswith("www.http"): tries = ["https://" + v, "http://" + v]
    else: return []
    return [u for u in tries if "." in urllib.parse.urlsplit(u).netloc and "@" not in urllib.parse.urlsplit(u).netloc and " " not in u]


class Sites:
    """Each address is asked for once; the answer is kept in websites.json beside this file."""
    def __init__(self):
        self.file = BAKE / "websites.json"
        self.seen = json.loads(self.file.read_text()) if self.file.exists() else {}
        self.want: set[str] = set()

    def check(self, urls):
        from concurrent.futures import ThreadPoolExecutor
        def one(u):
            r = {"checked": datetime.date.today().isoformat()}
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers={**AGENT, "Accept": "text/html,*/*"}), timeout=25) as a:
                    body = a.read(200_000).decode("utf-8", "replace")
                    m = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
                    r.update(ok=True, status=a.status, final=a.geturl(), title=" ".join(m[1].split())[:120] if m else "")
            except urllib.error.HTTPError as e:
                r.update(ok=False, status=e.code)
            except Exception as e:
                r.update(ok=False, status=0, error=type(e).__name__)
            return u, r
        todo = sorted(set(urls) - set(self.seen))
        with ThreadPoolExecutor(6) as ex:
            self.seen.update(ex.map(one, todo))
        self.file.write_text(json.dumps(dict(sorted(self.seen.items())), indent=1, ensure_ascii=False) + "\n")

    def first(self, values):
        for v in values:
            for u in web_address(v):
                r = self.seen.get(u)
                if r and r.get("ok") and not r.get("drop"): return u
        return None


class Homes:
    def __init__(self, parquet, pbf):
        t = pq.read_table(parquet, columns=["wkb", "class", "subtype"])
        g = shapely.transform(shapely.from_wkb(t["wkb"].to_numpy(zero_copy_only=False)), local)
        self.area = shapely.area(g)
        self.foot = g
        self.tree = shapely.STRtree(shapely.point_on_surface(g))
        cls = np.array([x or "" for x in t["class"].to_pylist()])
        sub = np.array([x or "" for x in t["subtype"].to_pylist()])
        self.house = np.isin(cls, HOUSE)
        unclassed = (cls == "") & np.isin(sub, ["", "residential"])
        sized = (self.area >= MIN_HOUSE) & (self.area <= MAX_HOUSE)
        # shops, offices and works on OpenStreetMap's commercial and industrial ground are not houses, whatever their size
        trade = []
        fp = osmium.FileProcessor(pbf).with_areas(osmium.filter.KeyFilter("landuse")).with_filter(osmium.filter.KeyFilter("landuse"))
        for o in fp:
            if o.is_area() and o.tags.get("landuse") in ("commercial", "retail", "industrial"):
                trade += [[[n.lon, n.lat] for n in r] for r in o.outer_rings()]
        ground = shapely.STRtree([shapely.transform(Polygon(r), local) for r in trade if len(r) >= 4])
        on_trade = np.zeros(len(g), bool)
        on_trade[ground.query(shapely.point_on_surface(g), predicate="within")[0]] = True
        self.house |= unclassed & sized & ~on_trade
        self.block = ~np.isin(cls, NOT_HOMES) & (self.area >= MIN_HOUSE)
        self.other = self.block & ~self.house & (cls != "apartments")

    def inside(self, g):
        return self.tree.query(g, predicate="contains")

    def buildings(self, at):
        """How many separate buildings: footprints that touch are one, since a block is often mapped in parts."""
        at = at[self.block[at]]
        return len(polygons(unary_union(shapely.buffer(self.foot[at], 0.5)))) if len(at) else 0


def complex_kind(name, members):
    r = {m.get("r") for m in members}
    if "trailer_park" in r or "mobile" in r or re.search(r"\bmobile home", name, re.I): return "Mobile home park"
    if "condominium" in r or re.search(r"\bcondo", name, re.I) or any(m["k"] == "Condominium" for m in members): return "Condo complex"
    if re.search(r"\btown ?(?:hom|hous)", name, re.I): return "Townhome complex"
    return "Apartment complex"


def main(shapes, osm, pbf, parquet):
    labels = json.loads(Path(shapes).read_text())["labels"]
    raw = json.loads(Path(osm).read_text())
    places = json.loads((CITY.parent.parent / "web/public/city/places.json").read_text())["places"]
    towns = [(f["properties"], shapely.transform(shape(f["geometry"]), local)) for f in json.loads((CITY / "areas.geojson").read_text())["features"]]
    town_tree = shapely.STRtree([g for _, g in towns])

    def town_at(pt):
        hit = town_tree.query(pt, predicate="within")
        if not len(hit): return None
        p = towns[min(hit, key=lambda i: towns[i][1].area)][0]
        return f"{p['name']}, {'Kansas' if p['state'] == 'KS' else 'Missouri'}" if p["name"] == "Kansas City" else p["name"]

    hoods = [(f["properties"]["nbhname"].strip(), shapely.transform(shape(f["geometry"]), local))
             for f in get_json(f"{KCMO}/vq6h-tqrf.geojson?$limit=5000")["features"] if f.get("geometry") and f["properties"].get("nbhname")]
    # only the association's name, kind, website and ground: its record also names contacts, which are never asked for
    assoc = get_json(f"{KCMO}/58bj-mewu.geojson?" + urllib.parse.urlencode({"$select": "grouptitle,grouptype,status,groupwebsite,the_geom", "$limit": 5000}))["features"]
    assoc = [(key(ORG.sub("", p["grouptitle"])), p["groupwebsite"], shapely.make_valid(shapely.transform(shape(f["geometry"]), local)))
             for f in assoc if (p := f["properties"]).get("groupwebsite") and f.get("geometry") and p.get("status") == "Active"
             and p.get("grouptype", "").lower() == "neighborhood association"]
    homes = Homes(parquet, pbf)

    # which county plat numbers stand for one name only: the county reuses some, and their lot counts cannot be told apart
    plat_names = defaultdict(set)
    for l in labels:
        for r in l["of"]:
            if r["src"] == "platte": plat_names[r.get("cv")].add(key(l["n"]))

    items = []  # what each card is made from
    for l in labels:
        ms = l["of"]
        area_of = lambda src: [r for r in ms if r["src"] == src and r.get("g")]
        own = area_of("osm") or area_of("platte")
        g = poly([ring for r in own for ring in r["g"]]) if own else MultiPolygon()
        hood = any(r["k"] in ("place=neighbourhood", "place=quarter") for r in ms)
        items.append({"label": l, "name": l["n"], "x": l["x"], "z": l["z"], "g": g, "members": ms,
                      "kind": "Neighborhood" if hood else complex_kind(l["n"], ms) if l["c"] else "Subdivision",
                      # an outline drawn round single buildings is not the complex's ground
                      "ground": any(not r["k"].startswith("building=") for r in own)})

    town_names = {f["name"] for f, _ in [(p, g) for p, g in towns]}
    by_name = defaultdict(list)
    for r in raw:
        if r["k"].startswith("place=") and r.get("g"): by_name[key(r["n"])].append(r)
    for p in places:
        # the same choice web/src/main.ts letters as a neighborhood
        if p["k"] not in ("suburb", "neighbourhood", "village", "quarter") or p["n"] in town_names: continue
        x, z = p["x"], -p["y"]
        pt, k = Point(x, p["y"]), key(p["n"])
        kc = [g for n, g in hoods if key(n) == k and g.distance(pt) < 1500]
        mine = [r for r in by_name[k] if poly(r["g"]).distance(pt) < 1500]
        g = min(kc, key=lambda g: g.distance(pt)) if kc else unary_union([poly(r["g"]) for r in mine]) if mine else MultiPolygon()
        records = [{**r, "src": "osm"} for r in raw if r["k"].startswith("place=") and key(r["n"]) == k and math.hypot((r["lon"] - C["lon"]) * M_LON - x, (r["lat"] - C["lat"]) * M_LAT - p["y"]) < 800]
        items.append({"point": True, "name": p["n"], "x": x, "z": z, "g": shapely.make_valid(g), "members": records, "kind": "Neighborhood", "ground": True, "official": bool(kc)})

    sites = Sites()
    for it in items:
        order = sorted(it["members"], key=lambda r: r["k"].startswith("building="))
        it["urls"] = [r["web"] for r in order if r.get("web")]
        if it["kind"] in ("Neighborhood", "Subdivision") and not it["g"].is_empty:
            k = key(it["name"])
            it["urls"] += [u for n, u, g in assoc if n == k and g.distance(it["g"]) < 100]
    sites.check(u for it in items for v in it["urls"] for u in web_address(v))

    pictures = json.loads((BAKE / "pictures.json").read_text()) if (BAKE / "pictures.json").exists() else {}
    cells, points, stats, used = defaultdict(dict), [], Counter(), set()
    for it in items:
        g, kind, name = it["g"], it["kind"], it["name"]
        d = {"k": kind}
        t = town_at(Point(it["x"], -it["z"]))
        if t: d["t"] = t
        rings = outline(g) if not g.is_empty else []
        if rings: d["r"] = rings
        complex_ = kind not in ("Neighborhood", "Subdivision")
        plats = {r.get("cv"): r for r in it["members"] if r["src"] == "platte" and r.get("lots") and r.get("g")}
        lots = 0
        if rings and not complex_ and plats and all(cv and len(plat_names[cv]) == 1 for cv in plats):
            parts = [poly(r["g"]) for r in plats.values()]
            u = unary_union(parts)
            # replats lie over one another and would count twice; a plat covering little of the outline is only part of it
            if sum(p.area for p in parts) <= 1.1 * u.area and u.area >= 0.8 * g.area: lots = sum(r["lots"] for r in plats.values())
        if lots: d["l"] = lots
        if rings:
            at = homes.inside(g)
            if complex_:
                n = homes.buildings(at)
                if it["ground"] and n >= 2: d["b"] = n
            else:
                n = int(homes.house[at].sum())
                if lots: ok = n >= MIN_COUNT and LOTS_LOW * lots <= n <= LOTS_HIGH * lots
                else: ok = n >= MIN_COUNT and n / (g.area / 1e4) >= MIN_DENSITY[kind]
                if ok and kind == "Neighborhood":
                    big = int(homes.other[at].sum()) + int((homes.block[at] & ~homes.house[at] & ~homes.other[at]).sum())
                    ok = big <= OTHER_SHARE * (n + big)
                if ok: d["h"] = n
        url = sites.first(it["urls"])
        if url: d["u"] = url
        pid = f"{name}|{t or ''}"
        if pid in pictures:
            d["p"] = pictures[pid]
            used.add(pid)
        for f, what in (("r", "outline"), ("h", "houses"), ("l", "lots"), ("b", "buildings"), ("u", "website"), ("p", "picture")):
            if f in d: stats[f"{'neighborhood' if kind == 'Neighborhood' else 'complex' if complex_ else 'subdivision'} {what}"] += 1
        if "h" in d or "l" in d or "b" in d: stats[f"{'neighborhood' if kind == 'Neighborhood' else 'complex' if complex_ else 'subdivision'} homes"] += 1
        stats["neighborhood" if kind == "Neighborhood" else "complex" if complex_ else "subdivision"] += 1
        if it.get("point"): points.append({"n": name, "x": it["x"], "z": it["z"], **d})
        else: cells[it["label"]["cell"]][it["label"]["id"]] = d

    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    (OUT / "d").mkdir(exist_ok=True)
    for f in (OUT / "d").glob("*.json"): f.unlink()
    for cell, rows in cells.items(): (OUT / "d" / f"{cell}.json").write_text(dump(rows))
    (OUT / "d" / "places.json").write_text(dump(points))
    # every name, for the search box
    hoods_ = {i for rows in cells.values() for i, d in rows.items() if d["k"] == "Neighborhood"}
    index = [[l["n"], l["x"], l["z"], 2 if l["id"] in hoods_ else 1 if l["c"] else 0, l["id"], town_at(Point(l["x"], -l["z"])) or "", l["cell"]] for l in labels]
    (OUT / "index.json").write_text(dump(index))
    print(json.dumps(dict(sorted(stats.items())), indent=1))
    print("point neighborhoods:", len(points), "with an official outline:", sum(1 for i in items if i.get("official")))
    print("pictures not matched to a label:", sorted(set(pictures) - used))
    sizes = [f.stat().st_size for f in (OUT / "d").glob("*.json")]
    print("detail files:", len(sizes), "bytes:", sum(sizes), "largest:", max(sizes), "index:", (OUT / "index.json").stat().st_size)


if __name__ == "__main__":
    main(*sys.argv[1:5])
