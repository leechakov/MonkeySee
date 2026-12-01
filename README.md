# MonkeySee

A streaming catalog and request app for a home media server. It shows what's new on your streaming services (Netflix, Prime Video, HBO Max, Hulu, Disney+, Paramount+, Peacock), what's newly out to rent or buy, and what's coming soon, and lets you request anything to the server in a tap. It replaces Seerr's interface day to day: Seerr stays the system of record for requests, Radarr and Sonarr do the downloading, and Jellyfin holds the library.

Source: <https://github.com/leechakov/MonkeySee>. Image: `ghcr.io/leechakov/monkeysee:latest`, built by CI on every push to `main`.

Working on the code? Start with [`CLAUDE.md`](CLAUDE.md): architecture, data model, conventions, how to test and preview, and how changes ship.

## What you can do

- **Discover.** A long page of rows, newest first: Just released, Available from theaters (new to rent or buy), Coming soon, New this month, Recommended for you, Just added (older titles a service just picked up), per-service "New on …" rows, your MDBList lists, genre and theme rows, and *Because you have …* rows built from your library. Filter the whole page by service or by studio or network. Every row has View all; on desktop, rows scroll with arrow buttons.
- **Search.** Your catalog plus everything TMDB knows (the same search Seerr uses), in one list. A film that isn't out yet shows its release date and can be requested like anything else. Actors, directors and other people who match appear in a row above the titles; tap one for everything they're in.
- **Title page.** Where to watch, trailer, rating, cast and crew (tap a person for their other work), related titles, and request status. Series let you pick seasons.
- **Request.** One tap for movies, season picker for series. Requests go to Seerr and are protected by a passcode that each device asks for once.
- **Downloads.** What needs attention (stalled or stuck torrents, Radarr/Sonarr warnings), what's downloading with progress and time left, and every request with a plain status: Not out yet, Searching, Not found, Downloading, Available, Failed. For *Not found*, see why (an indexer search with each release and the reason it was skipped) and grab any release, even a rejected one. MonkeySee also retries stuck requests daily.
- **Library.** Everything in Jellyfin, searchable. Delete a title from here to remove its files and stop Radarr or Sonarr watching it.
- **Lists.** Pick curated lists from MDBList (A24, award winners, trending…); each becomes a Discover row of what's on your services.
- **Collections.** Every ready-made row, with how many titles each has.
- **Catalog.** Sync health, last backup, the weekly TMDB cross-check and alert status. On desktop it's the *Last sync* box at the bottom of the sidebar; on a phone it's under More.
- **Add to home screen.** On iPhone: Safari → Share → Add to Home Screen. It runs full screen, with haptic taps on actions you confirm (iOS 18 and later).

## Where the data comes from

| Source | What for | Cost |
| --- | --- | --- |
| Watchmode | Netflix, HBO Max, Hulu, Disney+, Paramount+ and Peacock catalogs | Free plan: 2,500 credits a month; `cli services` shows what the current schedule uses |
| TMDB | Prime Video (JustWatch data), new to rent or buy, coming soon, details, posters, cast, ratings, recommendations, search | Free |
| Seerr | Request status; where requests are created | Your server |
| Radarr, Sonarr | What's on disk, the download queue, indexer searches and grabs, deletes | Your server |
| qBittorrent | Torrent progress (read only) | Your server |
| Jellyfin | Your library | Your server |
| MDBList | Curated lists for Discover rows | Free: 1,000 requests a day; MonkeySee uses about one per list per day |

## Schedules

All times America/New_York.

| When | What |
| --- | --- |
| 6:23 a.m. daily | Catalog sync. Movies from every service daily; series weekly, because Sonarr already follows new episodes of shows you have. Each list is diffed against its last run: new titles get a date added; a title is removed only after 2 missed syncs; a failed page makes the run *partial* and changes nothing; a count swing over 10% *holds* the run until you confirm it. TMDB enrichment runs after the sync (refreshed every 30 days per title). |
| Every 10 min | Seerr mirror: what's requested, processing or available. |
| Every 5 min | Downloads check (qBittorrent, Radarr/Sonarr queues); alerts on torrents stuck 2 hours or more. |
| Every 15 min | Jellyfin library. |
| 3:41 a.m. daily | Backup (see below). |
| 4:13 a.m. daily | Re-search up to 5 *Not found* requests (each for up to 7 days, once stuck 2 days). |
| 5:37 a.m. daily | Refresh your MDBList lists. |
| 5:17 a.m. Sundays | TMDB cross-check of the Netflix catalog. |
| Hourly | Alert check. |

On first start, or if no sync ran in the last 24 hours, it syncs straight away. Restarts don't re-sync. English-original titles only by default (`LANGUAGE_RULE=en`); that's applied when reading, so changing it needs no re-sync.

## Run it on MonkeyServer

### 1. Let the server pull the image (once)

The package is private. Create a classic token on the `leechakov` GitHub account with **read:packages** only (Settings → Developer settings → Personal access tokens → Tokens (classic)), then:

```bash
docker login ghcr.io -u leechakov      # paste the token as the password; it isn't shown
```

### 2. Settings file

```bash
mkdir -p ~/server/config/monkeysee
cd ~/server/compose
cp ~/MonkeySee/.env.example monkeysee.env
nano monkeysee.env
chmod 600 monkeysee.env
```

Add a key without it appearing on screen:

```bash
read -rsp "Key: " K && echo && echo "MDBLIST_API_KEY=$K" >> ~/server/compose/monkeysee.env && unset K
```

### 3. Compose service (`~/server/compose/docker-compose.yml`)

```yaml
  monkeysee:
    image: ghcr.io/leechakov/monkeysee:latest
    container_name: monkeysee
    user: "1000:1000"
    networks:
      - server_network
    environment:
      - TZ=America/New_York
    env_file:
      - ./monkeysee.env
    volumes:
      - /home/lee-chakov/server/config/monkeysee:/data
    ports:
      - 8484:8484
    depends_on:
      - seerr
    restart: unless-stopped
```

### 4. Start and update

```bash
cd ~/server/compose && docker compose pull monkeysee && docker compose up -d monkeysee
docker logs --tail 50 monkeysee
```

Open <http://monkeyserver.local:8484>. The same `pull` and `up -d` updates it later. Monitor `http://monkeysee:8484/healthz` in Uptime Kuma: it returns 503 when a sync is held, failing or more than 36 hours old.

## Settings

Required: `WATCHMODE_API_KEY`, `TMDB_READ_TOKEN` (the long v4 read token), `SEERR_API_KEY`. Everything else is optional; `.env.example` lists all of them with defaults.

| Setting | What it does |
| --- | --- |
| `APP_PASSCODE` | Required to request, cancel, retry, grab, delete or change lists. Ten wrong tries from one device pause it for 15 minutes. |
| `SEERR_URL` | Default `http://seerr:5055`. `SEERR_USER_ID` makes requests as another Seerr user (they then wait for approval). |
| `RADARR_API_KEY`, `SONARR_API_KEY` | Library, download status, *Not found* searches and grabs, delete from library. URLs default to `http://radarr:7878` and `http://sonarr:8989`. |
| `QBIT_USERNAME`, `QBIT_PASSWORD` | Torrent progress. `QBIT_URL` defaults to `http://gluetun:8080` (qBittorrent runs behind the VPN container). |
| `JELLYFIN_API_KEY` | The Library page. `JELLYFIN_URL` defaults to `http://jellyfin:8096`; if Jellyfin uses host networking, point it at the Docker network's gateway address instead. |
| `MDBLIST_API_KEY` | The Lists page and list rows. |
| `ALERT_URL` | An ntfy topic URL (long random name) or a Discord webhook. `ALERT_TOKEN` for a protected ntfy topic; `APP_URL` is opened when you tap an alert. |
| `BACKUP_DIR`, `BACKUP_KEEP` | Where backups go (default `/data/backups`) and how many are kept (14). |
| `SERVICES` | Which services to track. Default `netflix,prime,hbomax,hulu,disney,paramount,peacock`. |
| `TRACK_DIGITAL`, `TRACK_UPCOMING` | Turn off *Available from theaters* or *Coming soon*. |
| `LANGUAGE_RULE` | `en` (English-original only, default) or `all`. |
| `STALL_ALERT_HOURS` | How long a torrent can be stuck before an alert (default 2). |
| `NOT_FOUND_RETRY_*` | The daily retry: `_CRON`, `_MAX` (5 a day), `_DAYS` (7), `_AFTER_DAYS` (2). |
| `*_CRON` | Every schedule above can be changed. |

## Commands

```bash
docker exec monkeysee node dist/cli.js status          # health, counts, last 10 syncs
docker exec monkeysee node dist/cli.js sync            # sync movies now (add --series for series); costs Watchmode credits
docker exec monkeysee node dist/cli.js services        # titles per service and Watchmode credits a month
docker exec monkeysee node dist/cli.js confirm <id>    # apply a held sync
docker exec monkeysee node dist/cli.js enrich          # retry TMDB for titles that need it
docker exec monkeysee node dist/cli.js seerr-mirror    # refresh request status from Seerr now
docker exec monkeysee node dist/cli.js recs            # refresh the library and show top recommendations
docker exec monkeysee node dist/cli.js library         # library titles and their matches
docker exec monkeysee node dist/cli.js downloads       # qBittorrent, Radarr/Sonarr queues and requests
docker exec monkeysee node dist/cli.js themes [slug]   # Discover rows: size, keywords doing the work, samples
docker exec monkeysee node dist/cli.js keywords <text> # TMDB keywords containing <text>, with counts
docker exec monkeysee node dist/cli.js backup          # take a backup now
docker exec monkeysee node dist/cli.js crosscheck      # compare with TMDB's Netflix list now
docker exec monkeysee node dist/cli.js alerts          # what would alert right now
docker exec monkeysee node dist/cli.js alert-test      # send a test alert
```

## Backups and alerts

- **Backups, nightly.** A consistent copy of the database (`VACUUM INTO`), integrity-checked before it replaces anything, into `/data/backups`; the newest 14 are kept, and one is also taken at start if none ran in the last day. The date-added history can't be rebuilt, so keep copies off the main disk too: mount a second volume (for example `/mnt/external/monkeysee-backups:/backups`) and set `BACKUP_DIR=/backups`. To restore: stop the container, copy a backup over `~/server/config/monkeysee/monkeysee.sqlite`, start it.
- **Alerts.** One message when something goes wrong, a reminder after a day, one when it's fixed: sync held, failing or overdue; backup failed or older than 2 days; cross-check low; a torrent stuck too long.
- **TMDB cross-check, Sundays.** Compares our Netflix list with TMDB's (JustWatch data). Alerts when we have under 70% of TMDB's list, when under 85% of ours is on TMDB's (titles that left Netflix), or after a 10-point drop.

## Customizing Discover rows

Each row is a rule in `src/catalog/themes.ts`. A title joins a row when it matches **any** signal (a TMDB keyword, a genre or a Watchmode type) and passes **every** limit. To change them without rebuilding, put a `themes.json` in `~/server/config/monkeysee/` and restart: it replaces the whole built-in list, in the order given (copy the defaults from `themes.ts`), and a broken file is logged and ignored.

```json
[
  { "slug": "heists", "title": "Heists and cons",
    "signals": { "keywords": ["heist", "bank robbery", "con artist"] },
    "exclude": { "genres": ["Documentary", "Animation"] } },
  { "slug": "eighties", "title": "Made in the 80s", "kind": "movie", "year": { "min": 1980, "max": 1989 }, "sort": "rating" }
]
```

Fields: `slug`, `title`, `kind` (movie or series), `signals` {keywords, genres, types}, `require` {genres}, `exclude` {keywords, genres, types}, `services`, `how`, `year`, `rating`, `votes`, `runtime`, `seasons` (each `{min, max}`), `released` (`{withinDays}`), `aired` (`{withinDays, olderThanDays}`: a movie's release or a series' latest episode), `originals`, `addedWithin` (days), `sort` (added, rating, popularity, release, title, match, soon), `repeat`, `home` (false keeps it off Discover but in Collections), `special` (for-you or because).
