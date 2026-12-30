<!--injected-by-void-v1.9.1-->
## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->

# List2Maps

Turn any Google Maps shared list into a fast, filterable map on
OpenFreeMap. Void (Vite + React) on Cloudflare Workers. See
`README.md` for the user-facing story; this file is the working
manual for the next session.

## Architecture

- `pages/index.tsx` — the whole client: MapLibre map (clustered
  GeoJSON source), filters, list sidebar, detail panel, export.
  Client-mounted shell (`ssr = false` in `pages/index.server.ts`).
- `routes/api/list.ts` — `GET /api/list?url=…`: resolves a
  `maps.app.goo.gl` short link (no browser User-Agent — with one,
  Google serves a JS interstitial instead of the 302 carrying the
  list id), then one `getlist` call for the whole list.
- `routes/api/hours.ts` — `GET /api/hours?fid=…`: one
  `preview/place` call per place, 7-day hours + ChIJ place id.
- `routes/api/hours-batch.ts` — `POST /api/hours-batch`: up to 20
  places per request, bounded concurrency, per-fid SWR cache.
- `src/lib/google.ts` — resolve + getlist + preview/place + hours
  parser. Ported from the proven Want-to-go regenerate script.
- `src/lib/cache.ts` — SWR over `void/kv`: 4h fresh / 24h stale for
  lists (24h/7d for successfully fetched hours), with background
  refresh via `executionCtx.waitUntil`.
- `src/lib/geo.ts` — country + IANA timezone from coordinates/address
  (longitude bands for large countries, fixed-offset fallback).
- `src/lib/time.ts` — open-now / open-at evaluation per timezone.
- `src/lib/validation.ts`, `src/lib/ratelimit.ts` — Google-only link
  allowlist, input bounds, pb-injection guards, per-isolate rate limits.
- `routes/api/debug-seed.dev.ts` — dev-only KV seeding (`.dev`
  suffix, never ships).

## Data source caveats

- The list/hours endpoints are Google Maps' **undocumented internal
  endpoints** (against Maps ToS; caveat is in the README). Rating,
  review count and category are NOT in either response — never claim
  to show or filter by them.
- Hours are always the current week; the pb template can go stale —
  see the README's caveat section for the refresh procedure.

## Conventions and lessons (learned the hard way)

- **Google emits exactly `0,0` for places with no coordinates.**
  `parseListEntry` nulls 0,0 and the client `hasCoords` helper
  double-guards it. Without this, `fitBounds` spans the whole world
  and a marker sits on null island.
- **Map data must flow through a ref, not a mount-time closure.**
  The `load` / `style.load` handlers are created once; they read the
  latest filtered places via `filteredRef` and a shared `pushData`,
  so data lands whichever of style-load / list-load wins the race.
  A stale-closure version of this shipped empty markers. The same
  applies to `map.on('click', 'points', ...)`: it reads `listRef`,
  not the `list` state captured on mount (which was `null` forever,
  so clicking a marker did nothing).
- **MapLibre `Popup.remove()` fires `close` even when called by us.**
  Guard `popup.on('close', () => setSelected(null))` with an identity
  check against `selectedRef.current`; otherwise removing the old
  popup while selecting a new place clears the new selection.
- **Hours are on-demand + opt-in bulk; never cache throttled stubs.**
  Google returns a small HTTP 200 stub with no `ChIJ` place id when
  `preview/place` is rate-limited (especially from Cloudflare's shared
  egress IPs). `fetchPlaceHours` throws `UpstreamUnavailableError` for
  such responses (and non-OK HTTP), so `swrGet` never writes them to KV
  and the UI shows "temporarily unavailable" with a retry instead of
  a false "Hours not listed". Time filters no longer auto-fetch hours;
  `hoursOptIn` + `hoursGenRef`/`listGenRef` cancel overlapping batches,
  and `fetchHoursBatch` uses `/api/hours-batch` with low concurrency,
  exponential backoff + jitter, and omits failures so they can retry.
- **`npm run typecheck` runs `void prepare` first** (`pretypecheck`),
  otherwise `tsc` fails on a fresh clone with a missing
  `.void/tsconfig.json`.
- **Vite dev needs `optimizeDeps.exclude: ['maplibre-gl']`** — the
  dep optimizer doesn't pre-bundle MapLibre's worker, so in dev the
  worker URL 404s and the map stays blank. Production does NOT bundle
  the worker either: MapLibre v6 computes its worker URL at runtime
  (`./maplibre-gl-worker.mjs` relative to the bundle), which Vite
  cannot statically analyse, so the file was never emitted and the
  live map failed with "Worker failed to load" (404 on
  `/assets/maplibre-gl-worker.mjs`, 2026-11-19). The fix is in
  `pages/index.tsx`: import the worker with `?url` and hand it to
  MapLibre via `setWorkerUrl`, so Vite emits it as an asset in both
  dev and production. After any map change, confirm the built output
  actually contains a worker asset before deploying.
- **Mobile layout is stacked, not fixed-height.** Desktop is
  `100dvh` with an internally scrolling sidebar; on mobile
  (`max-width: 760px`) the app grows with its content (map 52dvh on
  top, list below, page scrolls) and the page carries a real
  `viewport` meta tag. Inputs are 16px on mobile so iOS doesn't
  auto-zoom on tap.
- **Short links must be fetched with no browser User-Agent.**
- **A fix is not done until it has been verified against real data.**
  Run `scripts/seed-dev.sh` (Node harness → seeds the dev KV), then
  screenshot-check the affected views in headless Chromium — never
  ask Chee to be the first pair of eyes. The stock Playwright
  Chromium build works for this (the Hatch browser blocks loopback
  navigation); see `scripts/harness/` and the verification captures
  in `verify-*.png`.

## Local verification environment

- workerd in this sandbox **cannot fetch the internet** (its TLS
  ignores the egress proxy). Local dev therefore runs on seeded KV
  data; a deployed Worker fetches directly. Never present this as an
  app bug.
- Headless screenshots need a forward proxy for tiles
  (`/tmp/shot/proxy.mjs` → egress proxy) and
  `--ignore-certificate-errors` (the proxy MITMs TLS). The proxy
  wedges under tile bursts — restart it if style/tile fetches start
  timing out while direct curl works.
- `/tmp` is a 512 MB tmpfs: keep big downloads (browser binaries)
  under `~/shot-work`, not `/tmp`.
- `pkill -f` patterns must use the `[x]` bracket trick AND must not
  appear literally elsewhere in the same command line, or the pkill
  kills its own shell.

