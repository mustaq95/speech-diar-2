import pytest
from fastapi.testclient import TestClient

import index

client = TestClient(index.app)

SAMPLE = {
    "latitude": 24.45, "longitude": 54.375, "timezone": "Asia/Dubai",
    "daily_units": {"time": "iso8601", "weather_code": "wmo code", "temperature_2m_max": "°C",
                    "temperature_2m_min": "°C", "precipitation_probability_max": "%"},
    "daily": {
        "time": ["2026-12-01", "2026-12-02", "2026-12-03"],
        "weather_code": [1, 3, None],
        "temperature_2m_max": [27.1, 26.4, 25.0],
        "temperature_2m_min": [21.0, 20.3, 19.8],
        "precipitation_probability_max": [None, 15, 0],
    },
}


@pytest.fixture(autouse=True)
def reset_cache(monkeypatch):
    monkeypatch.setitem(index._cache, "data", None)
    monkeypatch.setitem(index._cache, "at", 0.0)


def use_fetch(monkeypatch, failing=()):
    calls = []

    def fake(city):
        calls.append(city)
        if city in failing:
            raise OSError("down")
        return SAMPLE

    monkeypatch.setattr(index, "fetch", fake)
    return calls


def test_health():
    assert client.get("/api/health").json() == {"ok": True}


def test_weather_shape_and_values(monkeypatch):
    use_fetch(monkeypatch)
    r = client.get("/api/weather")
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "open-meteo" and body["updated"].endswith("Z")
    assert list(body["days"]) == ["2026-12-01", "2026-12-02"]
    assert body["days"]["2026-12-01"]["auh"] == {"max": 27.1, "min": 21.0, "code": 1, "rain": 0}
    assert body["days"]["2026-12-02"]["mk"] == {"max": 26.4, "min": 20.3, "code": 3, "rain": 15}
    assert set(body["days"]["2026-12-01"]) == {"auh", "mk", "md"}


def test_null_day_skipped():
    assert "2026-12-03" not in index.summarise("auh", SAMPLE)


def test_partial_failure(monkeypatch):
    use_fetch(monkeypatch, failing={"mk"})
    r = client.get("/api/weather")
    assert r.status_code == 200
    assert set(r.json()["days"]["2026-12-01"]) == {"auh", "md"}
    assert r.headers["cache-control"] == "no-store"
    assert index._cache["data"] is None  # a partial answer is never cached


def test_retry_recovers_a_flaky_city(monkeypatch):
    real = index.fetch
    fails = {"mk": 1}
    def flaky(city):
        if fails.get(city):
            fails[city] -= 1
            raise OSError("dropped")
        return real(city)
    use_fetch(monkeypatch)
    real = index.fetch
    monkeypatch.setattr(index, "fetch", flaky)
    monkeypatch.setattr(index.time, "sleep", lambda s: None)
    assert set(client.get("/api/weather").json()["days"]["2026-12-01"]) == {"auh", "md", "mk"}


def test_total_failure(monkeypatch):
    use_fetch(monkeypatch, failing=set(index.CITIES))
    r = client.get("/api/weather")
    assert r.status_code == 502
    assert r.json() == {"error": "Weather service unavailable. Showing typical temperatures."}


def test_cache_header_and_memory_cache(monkeypatch):
    calls = use_fetch(monkeypatch)
    r = client.get("/api/weather")
    assert r.headers["cache-control"] == "public, s-maxage=1800, stale-while-revalidate=3600"
    client.get("/api/weather")
    assert sorted(calls) == ["auh", "md", "mk"]
