# MonkeyServer: notes for Claude

You're running on MonkeyServer (Ubuntu 24.04, home server) in `~/server/compose`, through Remote
Control. The owner, Lee, approves each command from the Claude app. Keep replies short and say
what you're about to run and why.

## Layout

- Docker Compose stack: `~/server/compose/docker-compose.yml` (network `server_network`, which
  Docker names `compose_server_network`).
- App config and data: `~/server/config/<app>/`. Media: `/mnt/external/media/` (exFAT, mounts need `:shared`).
- Services include Plex, Jellyfin, Seerr (`seerr:5055`), Sonarr (`sonarr:8989`), Radarr
  (`radarr:7878`), Prowlarr, qBittorrent behind a VPN, Pi-hole, Uptime Kuma, Homepage, and MonkeySee.
- MonkeySee source: `~/MonkeySee` (GitHub `leechakov/MonkeySee`). CI publishes
  `ghcr.io/leechakov/monkeysee:latest` on every push to `main`; the server just pulls it.

## MonkeySee

Streaming catalog plus requests for this server: what's new on Netflix, Prime Video, HBO Max,
Hulu, Disney+, Paramount+ and Peacock, requested through Seerr; download status from
qBittorrent, Radarr and Sonarr; the library from Jellyfin. One container, SQLite in
`~/server/config/monkeysee/` (`/data` inside), settings in `~/server/compose/monkeysee.env`.
Web UI: http://monkeyserver.local:8484. Health: http://monkeysee:8484/healthz (503 when a sync
is held, failing or over 36 hours old).

```bash
cd ~/server/compose && docker compose pull monkeysee && docker compose up -d monkeysee   # update
docker logs --tail 100 monkeysee
docker exec monkeysee node dist/cli.js status        # health, counts, last 10 syncs
docker exec monkeysee node dist/cli.js services      # titles per service, Watchmode credits a month
docker exec monkeysee node dist/cli.js downloads     # qBittorrent, Radarr/Sonarr queues, request statuses
docker exec monkeysee node dist/cli.js seerr-mirror  # refresh request status from Seerr now
docker exec monkeysee node dist/cli.js recs          # refresh library + top recommendations
docker exec monkeysee node dist/cli.js library       # library titles and their catalog matches
docker exec monkeysee node dist/cli.js themes [slug] # Discover rows: size, keywords, samples
docker exec monkeysee node dist/cli.js keywords <text>
docker exec monkeysee node dist/cli.js crosscheck    # compare with TMDB's Netflix list
docker exec monkeysee node dist/cli.js confirm <id>  # apply a held sync (only after Lee agrees)
docker exec monkeysee node dist/cli.js backup | alerts | alert-test
```

Schedules (America/New_York): catalog sync 6:23 a.m. (costs Watchmode credits, so don't run
`sync` casually), Seerr mirror every 10 min, downloads every 5 min, Jellyfin every 15 min,
backup 3:41 a.m., Not found retry 4:13 a.m., MDBList lists 5:37 a.m., TMDB cross-check Sundays
5:17 a.m., alert check hourly. Alerts go to ntfy.

When something downloads inconsistently, check in this order: the request status in MonkeySee
(Downloads page or `cli downloads`), Sonarr/Radarr history for the grab and import, then
qBittorrent's seeding limits (a "Remove torrent and its files" limit can delete a download
before Sonarr imports it; "Stop torrent" is the safe setting).

When a change to MonkeySee's code is needed, describe it and let Lee take it to the chat where
it's being built; don't edit `~/MonkeySee` here unless asked. The repo's own `CLAUDE.md` explains
the code.

## Rules

- Never print, `cat`, `grep` or copy secrets: `~/server/compose/*.env`, `.env` files, app
  `config.xml` files, API keys, tokens, passwords. To check a setting exists, count it
  (`grep -c '^ALERT_URL=' file`) or print only its name.
- Don't run `docker compose down`, `docker system prune`, or anything that stops or deletes the
  whole stack, and don't delete media or app config. Restart one service at a time by name.
- Don't change Sonarr, Radarr, Seerr or Plex settings, or create Seerr requests, unless Lee asks.
- Paste multi-line commands one at a time; `docker compose` can swallow the next line.
