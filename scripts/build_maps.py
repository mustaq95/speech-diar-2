"""Build the offline Haram maps (web/public/maps/{makkah,madinah}.json) from OpenStreetMap.

Downloads each area in small tiles from the official OSM API (one-off, a request every 2 s), then keeps only what the
Map screen draws: mosque outlines, courtyards, buildings, roads/paths/rail, gates, stations, landmarks and amenities.
Map data © OpenStreetMap contributors, ODbL. Usage: python3 scripts/build_maps.py   (re-run to refresh)
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("MAPS_OUT") or os.path.join(ROOT, "web", "public", "maps")
CACHE = os.path.join(ROOT, "maps-src")  # raw downloads, git-ignored
API = "https://api.openstreetmap.org/api/0.6/map?bbox={},{},{},{}"
UA = "umrah-pass-offline-map/1.0 (personal trip app; one-off extract)"
ATTRIBUTION = "Map data © OpenStreetMap contributors (ODbL)"

CITIES = {
    "makkah": {"title": "Masjid al-Haram, Makkah", "center": (39.8262, 21.4225), "half": (0.0135, 0.0125)},
    "madinah": {"title": "Masjid an-Nabawi, Madinah", "center": (39.6111, 24.4672), "half": (0.0125, 0.0115)},
}
TILE = 0.0045  # degrees; small enough to stay under the API's 50,000-node limit in dense areas

ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "service", "living_street",
         "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
# Mosque gate names: "King Fahd Gate - 79", "Bab Makkah - 37", "باب بدر -19"; mall doors use the same words.
GATE_RE = re.compile(r"\b(gate|gates|bab|door)\b|باب", re.I)
MALL_RE = re.compile(r"mall|centre|center|tower|hotel|plaza|market", re.I)
PATHS = {"footway", "pedestrian", "steps", "path", "corridor", "cycleway", "track"}


def place_cat(t: dict) -> str | None:
    """OSM tags -> the Map screen's amenity category, or None if it is not an amenity we show."""
    a, s, tour, hc = t.get("amenity"), t.get("shop"), t.get("tourism"), t.get("healthcare")
    text = " ".join(t.get(k, "") for k in ("name", "name:en", "description")).lower()
    if a == "toilets" and ("wudu" in text or "ablution" in text or t.get("toilets:wudu") == "yes"):
        return "wudu"
    if a in ("ablution", "ablutions") or t.get("amenity") == "wudu" or "wudu" in text or "ablution" in text:
        return "wudu"
    if a in ("restaurant", "fast_food", "food_court"): return "food"
    if a in ("cafe", "ice_cream", "juice_bar"): return "cafe"
    if a == "toilets": return "toilet"
    if tour in ("hotel", "hostel", "guest_house", "apartment", "motel"): return "hotel"
    if a == "pharmacy" or hc == "pharmacy" or s == "chemist": return "pharmacy"
    if a in ("hospital", "clinic", "doctors", "dentist") or hc: return "health"
    if a == "atm" or t.get("atm") == "yes": return "atm"
    if a in ("bureau_de_change", "bank", "money_transfer"): return "money"
    if s in ("supermarket", "convenience", "grocery"): return "supermarket"
    if s: return "shop"
    if a == "place_of_worship" and t.get("religion", "muslim") == "muslim": return "mosque"
    if a in ("bus_station", "taxi") or t.get("highway") == "bus_stop" or t.get("public_transport") == "platform": return "transport"
    if a in ("parking", "parking_entrance"): return "parking"
    if tour == "information" or a in ("police", "lost_property_office"): return "info"
    return None


def is_landmark(t: dict) -> bool:
    """Named places pilgrims look for: Safa/Marwah (hills), Maqam Ibrahim, the Ka'bah, Rawdah, Green Dome, Zamzam points."""
    return bool(t.get("tourism") == "attraction" or t.get("historic") or t.get("landmark") == "1"
                or t.get("natural") in ("spring", "peak") or t.get("man_made") in ("dome", "water_well")
                or (t.get("place") == "square" and t.get("religion") == "muslim")
                or (t.get("amenity") == "place_of_worship" and t.get("building") == "religious"))


def fetch(city: str, w: float, s: float, e: float, n: float, depth: int = 0) -> list[str]:
    """Download one tile (cached on disk); split it in four if the API says it holds too many nodes."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f"{city}_{w:.4f}_{s:.4f}_{e:.4f}_{n:.4f}.osm")
    if not os.path.exists(path):
        req = urllib.request.Request(API.format(w, s, e, n), headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
        except urllib.error.HTTPError as err:
            if err.code == 400 and depth < 3:  # too many nodes: split the tile
                mx, my = (w + e) / 2, (s + n) / 2
                return [p for box in ((w, s, mx, my), (mx, s, e, my), (w, my, mx, n), (mx, my, e, n)) for p in fetch(city, *box, depth + 1)]
            raise
        with open(path, "wb") as f:
            f.write(data)
        time.sleep(2)  # be gentle with the OSM API
        print(f"  {city} tile {w:.4f},{s:.4f}: {len(data) // 1024} KB", file=sys.stderr)
    return [path]


def r5(x: float) -> float:
    return round(x, 5)  # about 1 m


def build(city: str, cfg: dict) -> dict:
    (cx, cy), (hx, hy) = cfg["center"], cfg["half"]
    w, s, e, n = cx - hx, cy - hy, cx + hx, cy + hy
    files = []
    x = w
    while x < e - 1e-9:
        y = s
        while y < n - 1e-9:
            files += fetch(city, round(x, 4), round(y, 4), round(min(x + TILE, e), 4), round(min(y + TILE, n), 4))
            y += TILE
        x += TILE

    nodes, ways, node_tags = {}, {}, {}
    for f in files:
        root = ET.parse(f).getroot()
        for el in root:
            tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
            if el.tag == "node":
                nodes[el.get("id")] = (float(el.get("lon")), float(el.get("lat")))
                if tags:
                    node_tags[el.get("id")] = tags
            elif el.tag == "way":
                ways[el.get("id")] = ([nd.get("ref") for nd in el.findall("nd")], tags)

    feats, seen_places = [], set()

    def add_place(cat, tags, lon, lat):
        name = tags.get("name:en") or tags.get("name")
        key = (cat, name, r5(lon), r5(lat))
        if key in seen_places:
            return
        seen_places.add(key)
        cuisine = ", ".join(c.strip().replace("_", " ").capitalize() for c in tags["cuisine"].split(";")) if tags.get("cuisine") else None
        info = {k: v for k, v in (("cuisine", cuisine), ("hours", tags.get("opening_hours")),
                                  ("phone", tags.get("phone") or tags.get("contact:phone")), ("brand", tags.get("brand")),
                                  ("level", tags.get("level"))) if v}
        f = {"k": "place", "cat": cat, "p": [r5(lon), r5(lat)]}
        if name: f["name"] = name
        if tags.get("name:ar") and tags.get("name:ar") != name: f["nameAr"] = tags["name:ar"]
        if info: f["info"] = info
        feats.append(f)

    for wid, (refs, t) in ways.items():
        coords = [nodes[r] for r in refs if r in nodes]
        if len(coords) < 2:
            continue
        closed = refs[0] == refs[-1] and len(coords) >= 4
        ring = [[r5(a), r5(b)] for a, b in coords]
        name = t.get("name:en") or t.get("name")
        hw, kind = t.get("highway"), None
        if closed and t.get("amenity") == "place_of_worship" and t.get("religion", "muslim") == "muslim" and t.get("building"):
            kind = "mosque"
        elif closed and (t.get("place") == "square" or t.get("man_made") == "courtyard" or (hw == "pedestrian" and t.get("area") == "yes") or t.get("area:highway") == "pedestrian"):
            kind = "courtyard"
        elif closed and t.get("building"):
            kind = "building"
        elif closed and (t.get("natural") == "water" or t.get("water")):
            kind = "water"
        elif closed and (t.get("leisure") in ("park", "garden") or t.get("landuse") in ("grass", "recreation_ground")):
            kind = "park"
        if kind:
            f = {"k": kind, "a": [ring]}
            if name: f["name"] = name
            feats.append(f)
        elif hw in ROADS:
            feats.append({"k": "road", "l": ring, **({"name": name} if name else {})})
        elif hw in PATHS:
            feats.append({"k": "path", "l": ring})
        elif t.get("railway") in ("rail", "light_rail", "subway", "monorail"):
            feats.append({"k": "rail", "l": ring})
        if name and is_landmark(t):  # Ka'bah, Maqam Ibrahim, Rawdah, Green Dome: shapes that are also landmarks
            feats.append({"k": "poi", "name": name, "p": [r5(sum(c[0] for c in coords) / len(coords)), r5(sum(c[1] for c in coords) / len(coords))]})
        cat = place_cat(t)
        if cat and (name or cat in ("toilet", "wudu", "atm", "parking")):
            lon = sum(c[0] for c in coords) / len(coords)
            lat = sum(c[1] for c in coords) / len(coords)
            add_place(cat, t, lon, lat)

    for nid, t in node_tags.items():
        lon, lat = nodes[nid]
        name = t.get("name:en") or t.get("name")
        if t.get("entrance") or t.get("door") or t.get("barrier") == "gate" and t.get("ref"):
            # Numbered mosque gates only: skip hotel/mall entrances ("Entrance 2 - Jabal Omar Hilton").
            if (t.get("ref") or (name and GATE_RE.search(name))) and not (name and MALL_RE.search(name)):
                f = {"k": "gate", "p": [r5(lon), r5(lat)]}
                ref = t.get("ref") or ", ".join(re.findall(r"\d+", name or ""))
                if ref: f["ref"] = ref
                if name: f["name"] = name
                feats.append(f)
            continue
        if t.get("railway") == "station" or t.get("public_transport") == "station":
            feats.append({"k": "station", "p": [r5(lon), r5(lat)], **({"name": name} if name else {})})
            continue
        cat = place_cat(t)
        if cat and (name or cat in ("toilet", "wudu", "atm", "parking", "transport")):
            add_place(cat, t, lon, lat)
        elif name and GATE_RE.search(name):
            if not MALL_RE.search(name):  # mosque gates only, not shopping-centre doors
                feats.append({"k": "gate", "name": name, "ref": ", ".join(re.findall(r"\d+", name)), "p": [r5(lon), r5(lat)]})
        elif name and is_landmark(t):
            feats.append({"k": "poi", "name": name, "p": [r5(lon), r5(lat)]})

    order = {"park": 0, "water": 0, "courtyard": 1, "building": 2, "mosque": 3, "rail": 4, "road": 5, "path": 6}
    feats.sort(key=lambda f: order.get(f["k"], 9))
    return {"city": city, "title": cfg["title"], "center": [cx, cy], "bbox": [r5(w), r5(s), r5(e), r5(n)],
            "attribution": ATTRIBUTION, "features": feats}


def main():
    os.makedirs(OUT, exist_ok=True)
    for city, cfg in CITIES.items():
        data = build(city, cfg)
        with open(os.path.join(OUT, city + ".json"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        kinds = {}
        for ft in data["features"]:
            k = ft["k"] if ft["k"] != "place" else "place:" + ft["cat"]
            kinds[k] = kinds.get(k, 0) + 1
        size = os.path.getsize(os.path.join(OUT, city + ".json")) // 1024
        print(f"{city}: {len(data['features'])} features, {size} KB — " + ", ".join(f"{k} {v}" for k, v in sorted(kinds.items())))


if __name__ == "__main__":
    main()
