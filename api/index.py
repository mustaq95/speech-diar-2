"""Trip app backend (Vercel Python serverless function, ASGI `app`)."""
import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

app = FastAPI()

CITIES = {
    "auh": (24.4539, 54.3773, "Asia/Dubai"),
    "mk": (21.4225, 39.8262, "Asia/Riyadh"),
    "md": (24.4672, 39.6111, "Asia/Riyadh"),
}
START, END = "2026-12-01", "2026-12-07"
CACHE_SECONDS = 30 * 60
CACHE_HEADER = "public, s-maxage=1800, stale-while-revalidate=3600"
_cache = {"at": 0.0, "data": None}


def fetch(city_key: str) -> dict:
    lat, lon, tz = CITIES[city_key]
    query = urllib.parse.urlencode({
        "latitude": lat, "longitude": lon, "timezone": tz, "start_date": START, "end_date": END,
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    })
    with urllib.request.urlopen(f"https://api.open-meteo.com/v1/forecast?{query}", timeout=8) as r:
        return json.load(r)


def summarise(city_key: str, payload: dict) -> dict:
    """Open-Meteo daily payload -> {date: {"max", "min", "code", "rain"}}, skipping days with nulls."""
    d = payload["daily"]
    rain = d.get("precipitation_probability_max") or []
    out = {}
    for i, date in enumerate(d["time"]):
        mx, mn, code = d["temperature_2m_max"][i], d["temperature_2m_min"][i], d["weather_code"][i]
        if None in (mx, mn, code):
            continue
        r = rain[i] if i < len(rain) else None
        out[date] = {"max": mx, "min": mn, "code": code, "rain": r if r is not None else 0}
    return out


def _one(city_key: str):
    for attempt in range(2):  # Open-Meteo occasionally drops one of three parallel calls; retry once
        try:
            return city_key, summarise(city_key, fetch(city_key))
        except Exception:  # one city failing must not sink the others
            if attempt:
                return city_key, None
            time.sleep(0.5)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/weather")
def weather():
    if _cache["data"] and time.time() - _cache["at"] < CACHE_SECONDS:
        return JSONResponse(_cache["data"], headers={"Cache-Control": CACHE_HEADER})
    with ThreadPoolExecutor(len(CITIES)) as pool:
        results = list(pool.map(_one, CITIES))
    if all(days is None for _, days in results):
        return JSONResponse({"error": "Weather service unavailable. Showing typical temperatures."}, status_code=502)
    days: dict = {}
    for city, by_date in results:
        for date, values in (by_date or {}).items():
            days.setdefault(date, {})[city] = values
    data = {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": "open-meteo",
        "days": dict(sorted(days.items())),
    }
    if any(days is None for _, days in results):  # partial: serve it, but don't cache it anywhere
        return JSONResponse(data, headers={"Cache-Control": "no-store"})
    _cache.update(at=time.time(), data=data)
    return JSONResponse(data, headers={"Cache-Control": CACHE_HEADER})


# --- Phone-to-phone sync (contract: SYNC.md) ---
CODE_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")
KEY_RE = re.compile(r"^(events\.\d{4}-\d{2}-\d{2}|pack|packed|rites)$")
MAX_VALUE_BYTES = 20000
NO_STORE = {"Cache-Control": "no-store"}


class UpstashStore:
    """Upstash Redis over REST: one hash per trip, field = key, value = {"value", "updated"} JSON."""

    def __init__(self, url: str, token: str):
        self.url, self.token = url, token

    def _cmd(self, *args):
        req = urllib.request.Request(self.url, data=json.dumps(args).encode(), method="POST", headers={
            "Authorization": f"Bearer {self.token}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.load(r)["result"]

    def get_all(self, trip: str) -> dict:
        flat = self._cmd("HGETALL", trip) or []
        return dict(zip(flat[::2], flat[1::2]))

    def get(self, trip: str, field: str):
        return self._cmd("HGET", trip, field)

    def set(self, trip: str, field: str, value_json: str):
        self._cmd("HSET", trip, field, value_json)


class BlobStore:
    """Vercel Blob: one public JSON file per trip at sync/<sha256>.json, {field: value_json}.

    Polling reads the CDN copy (free, at most CACHE_SECONDS old). Writes read the origin copy first
    (cache-busted) so the other phone's recent edits are merged, not overwritten.
    shortcut: two writes within the same second can still drop one; use Upstash for heavier use.
    """
    API = "https://blob.vercel-storage.com"
    CACHE_SECONDS = 60  # Vercel Blob's minimum CDN cache time

    def __init__(self, token: str):
        self.token = token
        store_id = token.split("_")[3]  # vercel_blob_rw_<storeId>_<secret>
        self.base = f"https://{store_id.lower()}.public.blob.vercel-storage.com"

    def _path(self, trip: str) -> str:
        return "sync/" + trip.removeprefix("trip:") + ".json"

    def _read(self, trip: str, fresh: bool) -> dict:
        url = f"{self.base}/{self._path(trip)}" + (f"?fresh={time.time_ns()}" if fresh else "")
        try:
            with urllib.request.urlopen(url, timeout=5) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return {}
            raise

    def get_all(self, trip: str) -> dict:
        return self._read(trip, fresh=False)

    def get(self, trip: str, field: str):
        return self._read(trip, fresh=True).get(field)

    def set(self, trip: str, field: str, value_json: str):
        doc = self._read(trip, fresh=True)
        doc[field] = value_json
        req = urllib.request.Request(
            f"{self.API}/?pathname={urllib.parse.quote(self._path(trip))}", data=json.dumps(doc).encode(), method="PUT",
            headers={"Authorization": f"Bearer {self.token}", "x-api-version": "11", "x-content-type": "application/json",
                     "x-add-random-suffix": "0", "x-allow-overwrite": "1", "x-cache-control-max-age": str(self.CACHE_SECONDS)})
        with urllib.request.urlopen(req, timeout=8) as r:
            r.read()


class MemoryStore:
    """Local dev/tests only: serverless instances do not share memory."""

    def __init__(self):
        self.data: dict = {}

    def get_all(self, trip):
        return dict(self.data.get(trip, {}))

    def get(self, trip, field):
        return self.data.get(trip, {}).get(field)

    def set(self, trip, field, value_json):
        self.data.setdefault(trip, {})[field] = value_json


_memory = MemoryStore()


def store():
    url = os.environ.get("KV_REST_API_URL") or os.environ.get("UPSTASH_REDIS_REST_URL")
    token = os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN")
    if url and token:
        return UpstashStore(url, token)
    if os.environ.get("BLOB_READ_WRITE_TOKEN"):
        return BlobStore(os.environ["BLOB_READ_WRITE_TOKEN"])
    return _memory if os.environ.get("SYNC_MEMORY") == "1" else None


def _err(status: int, message: str) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status, headers=NO_STORE)


def _open(request: Request):
    """-> (store, redis key) or an error response. The code itself is never stored, logged or returned."""
    s = store()
    if s is None:
        return None, _err(503, "Sync is not set up yet.")
    code = request.headers.get("x-trip-code", "")
    if not CODE_RE.match(code):
        return None, _err(401, "Enter a valid trip code.")
    return (s, "trip:" + hashlib.sha256(code.encode()).hexdigest()), None


@app.get("/api/sync/status")
def sync_status():
    return JSONResponse({"enabled": store() is not None}, headers=NO_STORE)


@app.get("/api/sync")
def sync_get(request: Request):
    opened, error = _open(request)
    if error:
        return error
    s, trip = opened
    try:
        raw = s.get_all(trip)
    except Exception:
        return _err(503, "Sync is temporarily unavailable.")
    items = {k: json.loads(v) for k, v in raw.items() if KEY_RE.match(k)}
    return JSONResponse({"items": items}, headers=NO_STORE)


@app.put("/api/sync")
async def sync_put(request: Request):
    opened, error = _open(request)
    if error:
        return error
    s, trip = opened
    try:
        body = await request.json()
    except ValueError:
        body = None
    if not isinstance(body, dict) or "value" not in body:
        return _err(400, "Invalid sync request.")
    key, updated = body.get("key"), body.get("updated")
    if not isinstance(key, str) or not KEY_RE.match(key):
        return _err(400, "Unknown list.")
    if not isinstance(updated, int) or isinstance(updated, bool):
        return _err(400, "Invalid sync request.")
    value_json = json.dumps(body["value"], ensure_ascii=False, separators=(",", ":"))
    if len(value_json.encode()) > MAX_VALUE_BYTES:
        return _err(400, "That list is too large to sync.")
    try:
        # HGET then HSET is not atomic; fine for a couple of travellers editing by hand.
        stored = s.get(trip, key)
        if stored is not None:
            current = json.loads(stored)
            if updated < current["updated"]:
                return JSONResponse({"saved": False, "item": current}, headers=NO_STORE)
        s.set(trip, key, json.dumps({"value": body["value"], "updated": updated}, ensure_ascii=False))
    except Exception:
        return _err(503, "Sync is temporarily unavailable.")
    return JSONResponse({"saved": True, "updated": updated}, headers=NO_STORE)
