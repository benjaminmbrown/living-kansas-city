"""Looks on Wikimedia Commons for pictures of the neighborhoods that have cards, for a person to choose from.

    uv run cities/kansas-city/bake/pictures.py osm.json [pictures-found.json]

osm.json is the output of names_osm.py. A file is offered only when something says which neighborhood it shows: it is in one of
Commons' categories of the area's neighborhoods, or it is the picture or category Wikidata records for the item OpenStreetMap
tags the neighborhood with. Only public domain, CC0, CC BY and CC BY-SA photographs with an author are offered. Nothing is added
to the map by this: look at each, and copy the good ones into pictures.json.
"""
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

CITY = Path(__file__).parent.parent
API = "https://commons.wikimedia.org/w/api.php"
ROOTS = ["Category:Neighborhoods in Kansas City, Missouri", "Category:Neighborhoods in Kansas City, Kansas"]
AGENT = {"User-Agent": "neighborhood-picture-bot/1.0 (map bake script)"}
FREE = re.compile(r"^(public domain|pd|cc0|cc by(-sa)? \d\.\d( \w+)?)$", re.I)
C = json.loads((CITY / "city.json").read_text())["center"]


def get(**q):
    """One request every three seconds. Told to slow down, wait as long as asked, twice at most; any other refusal stops the run."""
    url = API + "?" + urllib.parse.urlencode({"format": "json", "formatversion": 2, "maxlag": 5, **q})
    for go in range(3):
        time.sleep(3.0)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429 or go == 2: raise
            wait = int(e.headers.get("retry-after") or 120)
            print(f"asked to slow down, waiting {wait} s", flush=True)
            time.sleep(wait)


def text(v):
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", v or "")).split())


def files(**generator):
    """Files a generator names, with what is needed to credit them. Only freely licensed photographs with an author."""
    d = get(action="query", prop="imageinfo", iiprop="url|extmetadata|mime", iiurlwidth=500, **generator)
    out = []
    for p in d.get("query", {}).get("pages", []):
        i = (p.get("imageinfo") or [None])[0]
        if not i or i.get("mime") != "image/jpeg": continue
        m = {k: v.get("value") for k, v in i.get("extmetadata", {}).items()}
        licence, author = text(m.get("LicenseShortName")), text(m.get("Artist"))
        if not FREE.match(licence) or not author or m.get("Restrictions"): continue
        out.append({"title": p["title"], "u": i.get("thumburl", "").split("?")[0], "f": i.get("descriptionurl"), "a": author[:80], "c": licence,
                    **({"cu": m["LicenseUrl"]} if m.get("LicenseUrl") else {}), "d": text(m.get("ImageDescription"))[:200]})
    return out


def bare(category):
    """"Westport, Kansas City" and "River Market (Kansas City)" as the names the map letters."""
    return re.sub(r"(,| \()\s*(Kansas City|Independence|Overland Park).*$", "", category.removeprefix("Category:")).lower()


def categories():
    """Commons' own categories of the area's neighborhoods, by name."""
    out = {}
    for root in ROOTS:
        d = get(action="query", list="categorymembers", cmtitle=root, cmtype="subcat", cmlimit=500)
        for c in d.get("query", {}).get("categorymembers", []): out[bare(c["title"])] = c["title"]
    return out


def wikidata(ids):
    """The picture and Commons category Wikidata records for each item: id -> (file, category)."""
    out = {}
    for i in range(0, len(ids), 50):
        url = "https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode({"action": "wbgetentities", "format": "json", "props": "claims", "ids": "|".join(ids[i:i + 50])})
        time.sleep(3.0)
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as r:
            for q, e in json.load(r).get("entities", {}).items():
                c = e.get("claims", {})
                value = lambda p: c[p][0]["mainsnak"].get("datavalue", {}).get("value") if c.get(p) else None
                out[q] = (value("P18"), value("P373"))
    return out


def main(osm, out="pictures-found.json"):
    names = CITY / "static/names"
    hoods = [(p["n"], p) for p in json.loads((names / "d/places.json").read_text())]
    index = {r[4]: r[0] for r in json.loads((names / "index.json").read_text())}
    for f in sorted((names / "d").glob("[-0-9]*.json")):
        hoods += [(index[i], d) for i, d in json.loads(f.read_text()).items() if d["k"] == "Neighborhood"]
    # OpenStreetMap's own wikidata tag on a neighborhood of the same name
    tagged = {r["n"].lower(): r["wd"] for r in json.loads(Path(osm).read_text()) if r.get("wd") and r["k"] in ("place=neighbourhood", "place=suburb", "place=quarter")}
    facts = wikidata(sorted({tagged[n.lower()] for n, _ in hoods if n.lower() in tagged}))
    cats, found = categories(), {}
    for name, h in hoods:
        town = h.get("t") or ""
        file, category = facts.get(tagged.get(name.lower()), (None, None))
        got = [{**f, "by": "wikidata"} for f in files(titles="File:" + file)] if file else []
        for c in dict.fromkeys([cats.get(name.lower()), category and "Category:" + category]):
            if c: got += [{**f, "by": "category"} for f in files(generator="categorymembers", gcmtitle=c, gcmtype="file", gcmlimit=30)]
        got = list({f["f"]: f for f in got}.values())
        if got: found[f"{name}|{town}"] = got[:12]
        print(f"{len(got):3} {name}|{town}", flush=True) if got else None
    Path(out).write_text(json.dumps(found, ensure_ascii=False, indent=1))
    print(len(found), "neighborhoods with candidates")


if __name__ == "__main__":
    main(*sys.argv[1:3])
