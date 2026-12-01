# MonkeySee: working on the code

Everything needed to change MonkeySee is in this repo. `README.md` is for running it; this file is for changing it. Keep both current in the same commit as the change they describe.

## What it is

One container that serves a web app and runs scheduled jobs. It tracks what's on seven US streaming services plus new digital releases and upcoming premieres, enriches every title from TMDB, and turns requests into Seerr requests. It also reads Radarr, Sonarr, qBittorrent and Jellyfin to show download status and the library. Owner: Lee. It runs on his home server, MonkeyServer.

- Repo `github.com/leechakov/MonkeySee`, branch `main`.
- Image `ghcr.io/leechakov/monkeysee:latest`, built by CI.
- Data: one SQLite file, `/data/monkeysee.sqlite`, on the server at `~/server/config/monkeysee/`. The date-added history in `availability` can't be rebuilt from any source, so never write a migration that loses it.

## Stack

- **Server.** Node 22 (`node:sqlite`, WAL), TypeScript (ESM, `.js` import suffixes), Hono, zod 4 for config and input, croner for schedules.
- **Web.** React 19, react-router 7, TanStack Query 5, Tailwind 3. It is built by Vite into `dist/web`, and the server serves it.
- **Tests.** Vitest. Every external API has a fake.

## Map

```
src/
  main.ts            boot: config, db, server, scheduler, startupTasks
  app.ts             createApp(): wires clients and services; pipeline(), mirror(), backup()… ; startupTasks()
  server.ts          Hono app: /api (api/routes.ts), /healthz, static web with SPA fallback
  scheduler.ts       croner jobs (names below); cron strings come from config
  cli.ts             `node dist/cli.js <command>`; mirrors the jobs for manual runs
  config.ts          every env var, with defaults (zod). testConfig() for tests
  services.ts        the seven services: key, name, provider id, Watchmode vs TMDB source
  log.ts             JSON logs; redactUrl() hides apikey/token query params
  api/               routes.ts (all HTTP), types.ts (shared with web), passcode.ts (rate-limited check)
  clients/           thin HTTP clients: watchmode, tmdb, seerr, arr (Radarr+Sonarr), qbittorrent, jellyfin, mdblist; http.ts = FetchFn + retries
  sync/              catalog.ts (list pulls per service/slice), diff.ts (adds, misses, partial and held runs), services.ts
  enrich/tmdb.ts     TMDB details, keywords, cast, providers, recs into title_details etc.
  catalog/           queries.ts (cards, browse, title detail), themes.ts + rules.ts (Discover rows), homeService.ts + homeWorker.ts (Discover built on a worker thread and cached), companies.ts, newSeasons.ts
  search/tmdbSearch.ts  search beyond the catalog (TMDB /search/multi); negative card IDs
  seerr/             mirror.ts (Seerr media → seerr_media), requests.ts (requestTitle / requestMedia, seasons)
  downloads/         downloads.ts (qBit + arr queues + request statuses), releases.ts (Not found: interactive search, grab)
  library/           jellyfin.ts (sync), remove.ts (delete files + unmonitor through Radarr/Sonarr, with Jellyfin and Seerr cleanup)
  recs/              library.ts (Because you have / For you), mdblist.ts (picked lists → rows)
  ops/               backup.ts, alerts.ts (ntfy/Discord, remind after 24h, resolve), crosscheck.ts
  db/                db.ts (openDb, get/all/run helpers), migrations.ts (append-only)
  test-support/      fakes.ts (every API), serve-fakes.ts (fakes on ports for a live preview)
web/src/
  main.tsx           routes
  pages/             Discover, Browse (/movies /series /browse /search), TopRated, TitleDetail, Person, Downloads, Library, Lists, Collections, Catalog, More
  components/        Layout (sidebar/tab bar), TitleCard, Slider (Carousel), Filters, SlideOver, ConfirmDialog, ReleasesSheet, RequestButton, TrailerModal, Feedback (toasts), CompanyPicker, ui.tsx (BackButton, SearchField, LoadError…), icons.tsx
  lib/               api.ts (fetchers + types), guardedPost.ts (passcode flow), useModal.ts, haptics.ts, format.ts, scrollMemory.ts
  tokens.css         generated from Figma variables; tailwind.config.cjs maps them
test/fixtures/recorded/   real Watchmode/TMDB/Seerr responses the fakes replay
ops/claude/CLAUDE.md      instructions for Claude running on MonkeyServer itself (copied to ~/server/compose)
.claude/skills/           interface skills from github.com/jakubkrehel/skills (better-ui, better-layout, interface-review…); use them when reviewing or designing screens
```

## How data flows

1. **Catalog sync** (`app.pipeline`, daily). For each service, `sync/catalog.ts` pulls the list. Netflix, HBO Max, Hulu, Disney+, Paramount+ and Peacock come from Watchmode; Prime, digital releases and upcoming come from TMDB discover/providers. Movies are pulled daily and series weekly (slices). `sync/diff.ts` compares the result with the last run:
   - new rows in `availability` get `first_seen` (the date added);
   - a title is removed after `REMOVE_AFTER_MISSES` misses;
   - a failed page marks the run `partial`, and nothing is removed;
   - a swing over `MAX_SWING_PCT` marks it `held` until `cli confirm`;
   - `RETURN_WINDOW_DAYS` keeps a title's old date when it comes back quickly.
2. **Enrich.** Titles that are `tmdb_status = 'pending'` or stale get TMDB details. Changing what enrichment stores means adding a migration that sets everything back to pending (there are examples in `migrations.ts`).
3. **Discover.** `HomeService` builds rows on a worker thread (`homeWorker.ts`) from `themes.ts` rules plus the special rows (for-you, because-N, mdblist, new-seasons). It caches the result and rebuilds after syncs. `/api/home` serves the cache.
4. **Seerr mirror** (every 10 min). `seerr_media` holds each title's request status. Cards read it.
5. **Requests.** `POST /api/titles/:id/request` → `seerr/requests.ts` → Seerr. It is passcode-protected.
6. **Downloads** (every 5 min) combine qBittorrent, the Radarr/Sonarr queues and `seerr_media`. A request with nothing downloading is *Not found*. `releases.ts` runs an interactive search (stored in `release_checks`) and lets you grab a release. The daily `not-found-retry` job re-searches.
7. **Library.** `arr_titles` lists everything Radarr and Sonarr know, so Discover can hide what you have. `jellyfin_items` feeds the Library page. `library_items` and `library_recs` feed recommendations.

Scheduler jobs: `catalog-sync`, `seerr-mirror`, `backup`, `tmdb-crosscheck`, `downloads-watch`, `jellyfin`, `mdblist`, `not-found-retry`, `alert-check`. Each one is skipped when its keys aren't set.

## Data model

Tables: `titles` (one per Watchmode/TMDB title), `availability` (title × provider × region, with `first_seen`/`last_seen`; this is the history), `sync_runs`, `sync_observations`, `title_details`, `title_kinds`, `genres`/`title_genres`, `keywords`/`title_keywords`, `companies`/`title_companies`, `upcoming`, `rows` (custom theme JSON), `seerr_media`, `library_items`, `library_recs`, `arr_titles`, `jellyfin_items`, `release_checks`, `mdblist_lists`/`mdblist_items`, `job_state`. Views select `t.*` from `titles`, so a migration that adds title columns rebuilds them (see v2 and v16).

**Migrations** live in `src/db/migrations.ts`. They are append-only, numbered, and recorded in `schema_migrations`; `openDb` applies new ones in a transaction at boot. Never edit a shipped migration. Add v18 and up. The current last one is **v17** (MDBList).

## Ranking and rows

- **Ranker (v16).**
  - `rating_bayes = (vote_count*vote_average + 150*6.5) / (vote_count + 150)`.
  - `rank_score = popularity * (rating_bayes/6.5)^4`.
  - "Popular" sorts, Top rated, and search ordering use it. Tests: `catalog/rankScore.test.ts`.
- **Themes** (`catalog/themes.ts`, evaluated by `rules.ts`).
  - A title joins a row if it matches any `signals` and passes every limit. Rows show in array order.
  - `themes.json` in `DATA_DIR` replaces the list at runtime. The README documents the fields.
  - `aired` takes `withinDays` and/or `olderThanDays`. It means the release date for a movie and the latest episode for a series.
  - The release-date limits matter. **Just released** (`new-week`) is added within 7 days *and* released within 180 days. **Just added** (`just-added`) is added within 14 days and released more than 180 days ago, so an old film a service just picked up isn't called new.
  - Use `cli themes [slug]` to see a row's size and samples.
- **Cards** (`TitleCard`) show the rating under the title. `soon` drives the date badge. `soon.release: true` means a release date, not a premiere on a service.

## Search beyond the catalog

`/api/search/tmdb?q=` returns TMDB `/search/multi` results not already in the catalog, as normal `TitleCard`s with **negative IDs**: `tmdbCardId(type, id) = -(id*2 + (tv ? 1 : 0))`, decoded by `fromTmdbCardId`.

- `/api/titles/:id` with a negative ID builds the page from TMDB (`tmdbTitleDetail`).
- `requests.ts` decodes negative IDs, so request and seasons work the same as for catalog titles.
- Browse blends the results into one list: TMDB titles starting with the query first, then catalog results, then the other TMDB results.
- Don't label TMDB results differently. Lee asked that search results look like search results.
- **People.** The same route also returns `people` (`PersonResult[]`) from TMDB's `/search/person`, fetched in parallel; if that call fails, titles still come back. Stubs without a photo or popularity are dropped, and `role` is the first title they're known for, otherwise their job (Actor, Director…). Browse shows them in a People carousel above the titles, using `PersonCard` (the same card as Cast & Crew), which opens `/person?id=`.

## Web conventions

- **Figma is the source of truth for the interface.**
  - File key `XLM747LBJtlSjxB5eWAXtI`.
  - The page "App Designs" (`38:59`) holds the phone and desktop screens; the Components page is `0:1`.
  - When Lee says he changed something in Figma, read the changed nodes and match the code exactly: sizes, text styles, tokens, icon sizes.
  - Figma variables export to `web/src/tokens.css`. Use tokens and `.type-*` text classes, not raw values. Keep unused components, tokens and styles out of the file.
- **Layout.**
  - Phone: bottom tab bar, plus a More page (Downloads, Library, Lists, Collections, Catalog).
  - Desktop (`lg:`): a left sidebar with Discover, Movies, Series, Top rated, Collections, Library, Downloads, Lists. The *Last sync* box at its foot links to `/catalog`.
  - Desktop has no More page.
- **Back buttons.** Every deep page has a `BackButton` (`ui.tsx`). It is sticky below the safe area unless given `fixed`.
- **iPhone home-screen app.**
  - Respect `env(safe-area-inset-*)` on anything at the screen edge: SlideOver header and footer, toasts, sticky bars.
  - Inputs are 16px on phones, or iOS zooms.
  - Sticky filter chips on Discover.
- **Overlays.** Use `useModal(ref, open, onClose)`. It makes the background inert (except elements with `data-toasts` and `data-keep-active`), moves focus in and back, and lets Escape close only the top overlay; it also locks scroll. Use `ConfirmDialog` for destructive actions.
- **Toasts** (`Feedback.tsx`) appear at the bottom, above the tab bar, so they don't cover Back. Errors stay until dismissed.
- **Carousels.** Use `Carousel` from `Slider.tsx` for every horizontal row. On desktop it shows arrow buttons only when there's more to scroll.
- **Haptics.** `haptics.tap()` runs at the start of guarded posts and requests.
  - Android uses `navigator.vibrate`.
  - iOS 18 has no vibrate API, so the code clicks a hidden `<input type="checkbox" switch>` label, which iOS answers with a haptic. That trick is why `data-keep-active` exists.
- **Guarded actions.** Anything that changes the server goes through `useGuardedPost`: request, cancel, retry, grab, delete from library, add or remove a list. It asks for the passcode once per device and stores it in `localStorage` under try/catch.
- **Writing in the interface.** Plain and short; sentence case; no data-source disclosures in the footer. Statuses are: Not out yet, Searching, Not found, Downloading, Available, Failed.

## Server conventions

- Every external call goes through a client in `src/clients/` that takes a `FetchFn`, so tests inject fakes. Put keys in headers where the API allows it. MDBList only accepts `?apikey=`, and `redactUrl` keeps that key out of logs.
- New config goes in `config.ts` with a default, in `.env.example`, and in the README table.
- New HTTP routes go in `api/routes.ts`, with shared types in `api/types.ts`. Anything that changes state must use the `requirePasscode` middleware.
- Keep the qBittorrent integration read only: no pause, resume or delete.
- Library delete (`library/remove.ts`):
  - Radarr: `DELETE /movie/{id}?deleteFiles=true&addImportExclusion=false`.
  - Sonarr: `DELETE /series/{id}?deleteFiles=true&addImportListExclusion=false`.
  - Falls back to Jellyfin's `DELETE /Items/{id}` plus a refresh.
  - Clears the Seerr media so the title can be requested again.

## Test and preview

```bash
npm ci
npm run typecheck        # server, tests and web
npm test                 # vitest; all external APIs are fakes, no keys or network
npm run build            # tsc + vite → dist/ (dist/web is the UI)
```

Live preview with fakes and no real keys: `serve-fakes.ts` puts Watchmode on 18001, TMDB on 18002, Seerr on 18003, qBittorrent on 18004, Radarr on 18005, Sonarr on 18006, Jellyfin on 18007 and MDBList on 18008 (`FAKE_PORT_BASE` moves them; `FAKE_VARIED=1` varies the TMDB data).

```bash
npx tsx src/test-support/serve-fakes.ts &
DATA_DIR=/tmp/ms WATCHMODE_API_KEY=x TMDB_READ_TOKEN=x SEERR_API_KEY=x APP_PASSCODE=monkey \
WATCHMODE_BASE=http://127.0.0.1:18001 TMDB_BASE=http://127.0.0.1:18002 SEERR_URL=http://127.0.0.1:18003 \
QBIT_URL=http://127.0.0.1:18004 QBIT_PASSWORD=x RADARR_URL=http://127.0.0.1:18005 RADARR_API_KEY=x \
SONARR_URL=http://127.0.0.1:18006 SONARR_API_KEY=x JELLYFIN_URL=http://127.0.0.1:18007 JELLYFIN_API_KEY=x \
MDBLIST_BASE=http://127.0.0.1:18008 MDBLIST_API_KEY=x RUN_SCHEDULER=false npm run dev
```

- The app listens on 8484 and syncs on first start, which takes about a minute against the fakes.
- After `npm run build` it serves the built UI itself. For hot reload, run `npm run dev:web` (Vite on 5173, proxying `/api`).
- Check screens with Playwright, which is preinstalled in Claude's cloud workspace: phone at 390×844 and desktop at 1440×900.

Tests sit next to the code (`*.test.ts`). API tests build the whole app with `createApp(testConfig(...), { fakes })` and call `createServer(app).request(...)`. Tests that depend on the date must compute it relative to `now`, because fixtures are real, older titles.

## Ship

- Push to `main`. `.github/workflows/ci.yml` runs typecheck and tests, then builds and pushes `ghcr.io/leechakov/monkeysee:latest` (and `vX` tags).
- Check the run with `gh run list -R leechakov/MonkeySee` or `gh api repos/leechakov/MonkeySee/actions/runs`.
- Lee updates the server himself: `cd ~/server/compose && docker compose pull monkeysee && docker compose up -d monkeysee`.
- Migrations run on that start, and a backup is taken if none ran in the last day.

## Rules

- Never print, `cat`, `grep` or copy secrets: `.env` files, `~/server/compose/*.env`, app `config.xml`, API keys, tokens, passwords. To check a setting exists, count it (`grep -c '^ALERT_URL=' file`). Lee enters keys with `read -rsp` so they never show.
- Don't commit `.env`. `.env.example` holds names and defaults only.
- On MonkeyServer:
  - don't run `docker compose down`, `docker system prune`, or anything that stops the whole stack, and restart one service at a time;
  - don't delete media or app config;
  - don't change Sonarr, Radarr, Seerr or Plex settings, or create Seerr requests, unless Lee asks;
  - give multi-line commands one at a time.
- Figma upload and screenshot URLs are short-lived secrets; don't paste them into the repo. No photos of real people in Figma.
