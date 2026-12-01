# Sync between phones

A trip code links phones. Anyone with the code can read and change the shared lists, so it is only shared between the travellers.
The server stores data under a hash of the code, never the code itself.

## Synced keys
`events.YYYY-MM-DD` (a day's plan), `pack` (packing items), `packed` (ticked items), `rites` (Umrah steps done),
`meet` (meeting-point pin), `loc.m` / `loc.g` (Mustaq's / Ghuncha's last shared location: `{lat, lon, acc, at}`).
Not synced (per person): Tawaf/Sa'i counter, current Umrah step.

## API (all need header `X-Trip-Code: <code>`; code = 8–64 chars of `A-Za-z0-9-`)
- `GET /api/sync/status` (no header needed) → `{"enabled": true|false}` (false when no database is configured).
- `GET /api/sync` → `{"items": {"<key>": {"value": <json>, "updated": <ms since epoch>}}}`
- `PUT /api/sync` body `{"key": "<key>", "value": <json>, "updated": <ms>}` →
  `{"saved": true, "updated": <ms>}`, or when the server already has a newer value
  `{"saved": false, "item": {"value": ..., "updated": ...}}` (last write wins per key).
- Errors: 401 `{"error": "Enter a valid trip code."}`, 400 bad key or value over 20 kB, 503 `{"error": "Sync is not set up yet."}`.

## Storage
Upstash Redis (free tier) over its REST API, via env vars `KV_REST_API_URL` + `KV_REST_API_TOKEN`
(or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`). One Redis hash per trip: `trip:<sha256(code)>`, field = key, value = `{"value", "updated"}` JSON.
Local development: `SYNC_MEMORY=1` uses an in-process store (never in production; serverless instances do not share memory).
