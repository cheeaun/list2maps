<img src="public/logo.png" width="120" alt="List2Maps logo">

# List2Maps

**Turn any Google Maps shared list into a fast, filterable map.**

Paste a list link — a `maps.app.goo.gl` short link, a `google.com/maps`
list URL, or a bare list id — and get every place on
[OpenFreeMap](https://openfreemap.org/) (MapLibre GL, no API key):
clustered markers, search, country filter, open-now / open-at filters
judged in each place's own local time, GeoJSON + CSV export, and a
shareable `/?list=<link>` URL for the converted list.

![A 591-place vegetarian list across Singapore, clustered on OpenFreeMap](verify-list1-overview.png)

No Google account, no API key, no app to install.

**Live:** [list2maps.cheeaun.workers.dev](https://list2maps.cheeaun.workers.dev)

## Try it

- [SG vegetarian eats — 591 places](https://list2maps.cheeaun.workers.dev/?list=https%3A%2F%2Fmaps.app.goo.gl%2FJbTrPGaEyfKGRdkQ6) ([source list](https://maps.app.goo.gl/JbTrPGaEyfKGRdkQ6))
- [SG public spaces (POPS) — 34 places](https://list2maps.cheeaun.workers.dev/?list=https%3A%2F%2Fmaps.app.goo.gl%2Fpqa6pHk9wDWgr5RP8) ([source list](https://maps.app.goo.gl/pqa6pHk9wDWgr5RP8))

## Features

- **Every place, one call** — a single `getlist` fetch returns the
  whole list: name, address, coordinates, CID and `/g/` feature id.
- **Opening hours on demand** — one `preview/place` call per place,
  fetched when you select a place. Time filters can optionally load
  hours for the whole list in cancellable, backoff-protected batches of
  20. Places without a `/g/` id or CID (custom pins) stay in the list
  and are marked as having no hours; throttled lookups are never cached
  as "hours not listed".
- **Time filters that respect timezones** — "Open now" and "Open at
  [time] for [1–6 hours]" are evaluated in each place's local time,
  including overnight hours. Timezones are derived from coordinates
  (approximate outside mapped regions), with longitude bands for large
  countries.
- **Four basemaps** — Liberty, Bright, Positron, Fiord (dark).
- **Export** — the filtered list as GeoJSON or CSV; copy a share link
  for the current list.
- **Mobile-friendly** — map on top, list below, page scrolls, 16px
  inputs so iOS doesn't auto-zoom, no horizontal overflow.

- **Fast repeat visits** — server-side KV cache, stale-while-revalidate:
  lists fresh for 4 hours (stale up to 24 hours), successfully fetched
  hours fresh for 24 hours (stale up to 7 days).

![List2Maps on a phone: map on top, filters and list below](verify-mobile-top.png)

## How it works

```
Browser ── /api/list?url=<shared list link> ──► Worker
  │                                              ├─ resolve short link
  │                                              │  (maps.app.goo.gl → list id)
  │                                              ├─ getlist: whole list, 1 call
  │                                              └─ KV cache (SWR, 4h fresh)
  └── /api/hours-batch (POST) ──► Worker ──► preview/place: 7-day hours, 1 call/place
        └─ /api/hours?fid=… for single places
             └─ KV cache per place (SWR, 4h fresh)
```

Built with [Void](https://void.cloud/) (Vite + React on Cloudflare
Workers). The client is a single page: MapLibre map + list sidebar,
mobile-friendly (map on top, list below, page scrolls).

## Caveats (read this)

- The list and hours come from Google Maps' **undocumented internal
  endpoints**. They're free and keyless, but Google can change or block
  them, and bulk use is against Maps' Terms of Service. The official
  [Places API (New)](https://developers.google.com/maps/documentation/places/web-service)
  is the supported route.
- **Rating, review count and category are not in either response**,
  so the app doesn't show or filter by them.
- Hours are always the **current week**; the 4h cache keeps them
  fresh enough for a day's browsing, not for archival.
- Timezones are inferred from coordinates (with longitude bands for
  large countries and a fixed-offset fallback elsewhere), so DST and
  regional border transitions can be approximate.
- Public API routes have best-effort per-isolate rate limits and
  restrict outbound link fetches to Google hosts. Bulk `preview/place`
  lookups from Cloudflare's shared egress IPs can still be throttled by
  Google; hours are fetched on demand with an opt-in bulk load and
  retry/backoff rather than automatically for every time-filter click.
- The pb template for place details can go stale: if hours fetches
  start failing across the board, capture a fresh one from any place
  page's `/maps/preview/place` preload link and replace `PB_TEMPLATE`
  in `src/lib/google.ts` (same for the getlist pb — the code already
  falls back to extracting a fresh one from the list page).

## Develop

```sh
npm install
npm run dev        # http://localhost:5173 (Void dev server + local KV)
npm run build      # production build (Worker + client bundles)
npm run typecheck  # runs `void prepare`, then tsc --noEmit
```

Local dev note: workerd (the Workers runtime behind `vite dev`)
does its own TLS and can't use the sandbox egress proxy, so live
Google fetches fail in local dev. Two things make local verification
work anyway:

- `scripts/seed-dev.sh` runs the Node harness
  (`scripts/harness/harness.ts`, real fetches via Node) and POSTs the
  resulting KV envelopes to the dev-only `/api/debug-seed` route.
  Re-run it any time you want fresh data in local dev.
- `routes/api/debug-seed.dev.ts` (dev-only, never ships) accepts
  `POST { key, value }` to seed the local KV with a pre-fetched
  envelope.

Two dev gotchas worth knowing:

- MapLibre v6 computes its worker URL at runtime, so Vite doesn't emit
  the worker in dev or production on its own. `vite.config.ts` sets
  `optimizeDeps.exclude: ['maplibre-gl']` for dev, and `pages/index.tsx`
  imports `maplibre-gl-worker.mjs?url` and calls `setWorkerUrl` so the
  worker asset is emitted in both dev and production.
- Google emits exactly `0,0` for places with no coordinates; the
  parser (`parseListEntry`) treats 0,0 as missing, and the client
  (`hasCoords`) double-guards it, or `fitBounds` would span the
  whole world and a marker would sit on null island.

## Deploy

```sh
npx void deploy --platform cloudflare
```

Void opens the browser to sign in to Cloudflare on first deploy,
provisions the KV namespace, and prints the live URL (currently
[list2maps.cheeaun.workers.dev](https://list2maps.cheeaun.workers.dev)).
Later deploys reuse the saved target. For CI, `void init --github`
generates a workflow (needs a `CLOUDFLARE_API_TOKEN` repo secret).

## Layout

- `pages/index.tsx` — the whole client: MapLibre map, filters, list,
  detail panel, export.
- `pages/index.server.ts` — client-mounted shell (`ssr = false`) +
  loader with the example lists.
- `routes/api/list.ts` — `GET /api/list?url=…`
- `routes/api/hours.ts` — `GET /api/hours?fid=…&name=…&lat=…&lng=…&cid1=…&cid2=…`
- `routes/api/hours-batch.ts` — `POST /api/hours-batch` (up to 20 places).
- `routes/api/debug-seed.dev.ts` — dev-only KV seeding (see above).
- `scripts/harness/harness.ts` — Node harness: runs the real server
  lib against live Google data and dumps a KV manifest for seeding.
- `scripts/seed-dev.sh` — runs the harness, seeds the dev KV.
- `src/lib/google.ts` — resolve + getlist + preview/place + hours
  parser (ported from the proven Want-to-go regenerate script).
- `src/lib/cache.ts` — SWR over `void/kv` (4h fresh / 24h stale).
- `src/lib/geo.ts` — country + IANA timezone from coordinates/address.
- `src/lib/time.ts` — open-now / open-at evaluation per timezone.
- `src/lib/hours-client.ts` — client hours fetching + cancellable batching.
- `src/lib/validation.ts`, `src/lib/ratelimit.ts`, `src/lib/errors.ts` —
  API input checks, best-effort rate limiting, upstream-unavailable errors.
- `verify-*.png` — screenshot verification captures (real data, both
  example lists).
