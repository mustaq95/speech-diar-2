"""Trip app backend (Vercel Python serverless function, ASGI `app`)."""
import json
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from fastapi import FastAPI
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
