import json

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


# --- sync ---
CODE_A, CODE_B = "umrah-2026-abc", "other-trip-xyz"
ENV_VARS = ("KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "SYNC_MEMORY")


@pytest.fixture
def no_sync(monkeypatch):
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def mem(no_sync, monkeypatch):
    monkeypatch.setenv("SYNC_MEMORY", "1")
    monkeypatch.setattr(index, "_memory", index.MemoryStore())
    return index._memory


def put(code, key, value, updated):
    return client.put("/api/sync", headers={"X-Trip-Code": code}, json={"key": key, "value": value, "updated": updated})


def get(code):
    return client.get("/api/sync", headers={"X-Trip-Code": code})


def test_sync_status(no_sync, monkeypatch):
    assert client.get("/api/sync/status").json() == {"enabled": False}
    monkeypatch.setenv("SYNC_MEMORY", "1")
    assert client.get("/api/sync/status").json() == {"enabled": True}
    monkeypatch.delenv("SYNC_MEMORY")
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://x.upstash.io")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "t")
    assert isinstance(index.store(), index.UpstashStore)


def test_sync_not_set_up(no_sync):
    for r in (get(CODE_A), put(CODE_A, "pack", [], 1)):
        assert r.status_code == 503 and r.json() == {"error": "Sync is not set up yet."}


def test_sync_bad_code(mem):
    for r in (client.get("/api/sync"), get("short"), get("has space here"), put("bad_code!!", "pack", [], 1)):
        assert r.status_code == 401 and r.json() == {"error": "Enter a valid trip code."}


def test_sync_bad_key_and_oversized(mem):
    for key in ("weather", "events.12-01", "events.2026-12-01x", None):
        r = put(CODE_A, key, [], 1)
        assert r.status_code == 400 and r.json() == {"error": "Unknown list."}
    r = put(CODE_A, "pack", ["x" * 20000], 1)
    assert r.status_code == 400 and r.json() == {"error": "That list is too large to sync."}
    assert put(CODE_A, "pack", [], "soon").status_code == 400
    assert put(CODE_A, "pack", [], True).status_code == 400


def test_sync_round_trip_and_no_store(mem):
    r = put(CODE_A, "events.2026-12-03", [{"t": "09:00", "what": "Tawaf"}], 1000)
    assert r.json() == {"saved": True, "updated": 1000}
    assert r.headers["cache-control"] == "no-store"
    r = get(CODE_A)
    assert r.json() == {"items": {"events.2026-12-03": {"value": [{"t": "09:00", "what": "Tawaf"}], "updated": 1000}}}
    assert r.headers["cache-control"] == "no-store"
    assert put("short", "pack", [], 1).headers["cache-control"] == "no-store"
    assert CODE_A not in str(mem.data)  # only the hash is stored


def test_sync_older_update_rejected(mem):
    put(CODE_A, "packed", ["passport"], 2000)
    r = put(CODE_A, "packed", [], 1500)
    assert r.status_code == 200
    assert r.json() == {"saved": False, "item": {"value": ["passport"], "updated": 2000}}
    assert put(CODE_A, "packed", ["ihram"], 2000).json()["saved"] is True  # equal time wins
    assert get(CODE_A).json()["items"]["packed"]["value"] == ["ihram"]


def test_sync_shared_and_isolated(mem):
    phone1, phone2 = TestClient(index.app), TestClient(index.app)
    phone1.put("/api/sync", headers={"X-Trip-Code": CODE_A}, json={"key": "rites", "value": [1, 2], "updated": 5})
    assert phone2.get("/api/sync", headers={"X-Trip-Code": CODE_A}).json()["items"]["rites"]["value"] == [1, 2]
    assert get(CODE_B).json() == {"items": {}}


def test_sync_store_error(mem, monkeypatch):
    def boom(*a):
        raise OSError("down")
    monkeypatch.setattr(mem, "get_all", boom)
    r = get(CODE_A)
    assert r.status_code == 503 and r.json() == {"error": "Sync is temporarily unavailable."}


def test_upstash_commands(monkeypatch):
    sent = []
    results = iter([["pack", '{"value":[],"updated":1}', "rites", '{"value":[2],"updated":3}'], None, 1])

    class Resp:
        def __init__(self, result):
            self.body = json.dumps({"result": result}).encode()
        def read(self, *a):
            return self.body
        def __enter__(self):
            return self
        def __exit__(self, *a):
            pass

    def fake_urlopen(req, timeout):
        sent.append((req.full_url, req.get_method(), req.get_header("Authorization"), json.loads(req.data), timeout))
        return Resp(next(results))

    monkeypatch.setattr(index.urllib.request, "urlopen", fake_urlopen)
    s = index.UpstashStore("https://kv.example", "tok")
    assert s.get_all("trip:h") == {"pack": '{"value":[],"updated":1}', "rites": '{"value":[2],"updated":3}'}
    assert s.get("trip:h", "pack") is None
    s.set("trip:h", "pack", '{"value":[],"updated":9}')
    assert sent == [
        ("https://kv.example", "POST", "Bearer tok", ["HGETALL", "trip:h"], 5),
        ("https://kv.example", "POST", "Bearer tok", ["HGET", "trip:h", "pack"], 5),
        ("https://kv.example", "POST", "Bearer tok", ["HSET", "trip:h", "pack", '{"value":[],"updated":9}'], 5),
    ]


def test_blob_store_reads_cached_writes_fresh_and_merges(monkeypatch):
    files = {}  # path -> bytes, a fake Vercel Blob origin
    calls = []

    class Resp:
        def __init__(self, body):
            self.body = body
        def read(self, *a):
            return self.body
        def __enter__(self):
            return self
        def __exit__(self, *a):
            pass

    def fake_urlopen(req, timeout=None):
        url = req if isinstance(req, str) else req.full_url
        method = "GET" if isinstance(req, str) else req.get_method()
        calls.append((method, url))
        if method == "PUT":
            assert req.get_header("Authorization") == "Bearer vercel_blob_rw_StoreAB12_secret"
            assert req.get_header("X-allow-overwrite") == "1" and req.get_header("X-add-random-suffix") == "0"
            files[urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["pathname"][0]] = req.data
            return Resp(b'{"url":"x"}')
        path = urllib.parse.urlsplit(url).path.lstrip("/")
        if path not in files:
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        return Resp(files[path])

    import urllib.error, urllib.parse
    monkeypatch.setattr(index.urllib.request, "urlopen", fake_urlopen)
    s = index.BlobStore("vercel_blob_rw_StoreAB12_secret")
    assert s.get_all("trip:abc") == {}  # nothing yet: 404 is empty, not an error
    s.set("trip:abc", "pack", '{"value":["a"],"updated":1}')
    s.set("trip:abc", "rites", '{"value":[0],"updated":2}')  # second key merges with the first
    assert s.get_all("trip:abc") == {"pack": '{"value":["a"],"updated":1}', "rites": '{"value":[0],"updated":2}'}
    assert s.get("trip:abc", "pack") == '{"value":["a"],"updated":1}'
    gets = [u for m, u in calls if m == "GET"]
    assert gets[0] == "https://storeab12.public.blob.vercel-storage.com/sync/abc.json"  # polling uses the cached URL
    assert all("?fresh=" in u for m, u in calls[1:] if m == "GET" and u in gets[1:3])  # writes read the origin copy


def test_blob_store_is_used_when_only_blob_is_configured(monkeypatch):
    for k in ("KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "SYNC_MEMORY"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_StoreAB12_secret")
    assert isinstance(index.store(), index.BlobStore)
    assert client.get("/api/sync/status").json() == {"enabled": True}
