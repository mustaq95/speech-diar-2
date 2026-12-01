# Labbayk: Umrah journey

A personal Umrah companion for Mustaq & Ghuncha (1 to 7 December 2026). It is a single static page: open `index.html` or serve it with GitHub Pages.

- Live countdown to the next part of the journey
- Flight cards for the outbound and return Etihad flights
- Step-by-step rites with duas in Arabic, transliteration and English
- Tap counter for the 7 rounds of Tawaf and Sa'i
- Day-by-day plan for Abu Dhabi, Makkah and Madinah, plus a packing checklist

GitHub Pages serves `docs/` (run `./build-pages.sh` after editing `app.html` or `basit.html`).

Add `?now=2026-12-02T05:00:00%2B03:00` to the URL to preview any moment of the trip.

## Tests
- Unit: `cd web && npx vitest run` and `python -m pytest -q api`
- Browser (`web/e2e/*.cjs <url>`): `smoke`, `sync` (two phones), `partner` (two phones see each other on the map), `map`, `offline`,
  `mobile` (iPhone SE / 14 / 14 Pro Max / 15 Pro / 16), `read` (books).
  They run in Chromium by default; `BROWSER=webkit` runs them in WebKit, Safari's engine
  (`npx playwright install webkit && npx playwright install-deps webkit` once).
