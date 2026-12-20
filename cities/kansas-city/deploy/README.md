# Deploying Living Kansas City

GitHub builds the image and the server pulls it. No server credential lives on GitHub, which matters because the repository is public
and the server (104.207.67.130, the Oaken VPS) is shared. Its `/srv/oaken/POLICY.md` applies: put a card on the board before
installing packages, changing Caddy or adding timers.

```
push to main ──► image.yml: test, build, publish ghcr.io/benjaminmbrown/living-kansas-city:{main,sha-<commit>}
daily        ──► sync-upstream.yml: merge Living Boston main, test, push, start image.yml
every 5 min  ──► server: update.sh pulls :main, deploys a new commit, installs new tiles, health check, rolls back on failure
```

## Files

| File | What it does |
|---|---|
| `.github/workflows/image.yml` | Tests (`typecheck`, `npm test`, `build` with `CITY=kansas-city`), then builds and pushes the image, labelled with its commit |
| `.github/workflows/sync-upstream.yml` | Merges `RealMithrandir/living-boston` main once a day if it merges cleanly and passes the tests |
| `update.sh` | The server side: pull, check out the image's commit, tiles, `docker compose up`, health check, rollback |
| `living-kc-update.service`, `.timer` | Runs `update.sh` every 5 minutes |
| `compose.override.yaml` | Runs the published image (tagged `living-kansas-city:live` by `update.sh`) in place of a local build |

## One-time server setup

1. Docker Engine and the compose plugin (Docker's apt repository).
2. `git clone https://github.com/benjaminmbrown/living-kansas-city /opt/living-kansas-city`, then copy
   `cities/kansas-city/deploy/compose.override.yaml` to the top of that folder.
3. `/opt/living-kansas-city/.env` (mode 600), with at least these settings:
   ```
   CITY=kansas-city
   COMPOSE_PROJECT_NAME=living-kansas-city
   PUBLIC_URL=https://livingkc.org
   TRUST_PROXY=cloudflare
   DISABLE_ADAPTERS=^(openwaters|aisstream|aishub)$
   ```
   Ships are switched off: Kansas City has no harbor, and Open Waters AIS is free for personal use only.
   plus any keys (`KCATA_SWIFTLY_KEY` and so on). It is never committed. Before the site carries ads or affiliate links, the aircraft
   feed must move off adsb.fi (personal, non-commercial use); which provider replaces it is still open.
4. Copy the two systemd units to `/etc/systemd/system/`, then `systemctl enable --now living-kc-update.timer`.
5. Add a Caddy site for `livingkc.org` and `www.livingkc.org`: `reverse_proxy 127.0.0.1:8787` with `flush_interval -1`, so the live
   stream is not buffered. Copy how the existing oakenai.tech site gets its certificate behind Cloudflare.
6. Cloudflare DNS for livingkc.org: proxied A records to the server. Add the cache rules from `docs/DEPLOY.md` step 5.

## The image must be public

GitHub makes a new container package private, even for a public repository. After the first `image.yml` run, open the package
(github.com/benjaminmbrown?tab=packages, then living-kansas-city, then Package settings) and set its visibility to Public. The server then pulls it with no token.

## Tiles

The baked city is too large for git. After a bake, run `tools/pack-city.sh`. It writes `release/living-kansas-city-city-<v>.tar` and pins
it in `cities/kansas-city/tiles.env`. Upload the tar to a GitHub release named `city`, with `CITY_URL` set to that release's download
address, and commit `tiles.env`. The server installs the new tiles on its next run.

## Day to day

| | |
|---|---|
| Watch a deploy | `journalctl -u living-kc-update -f` |
| Deploy now | `systemctl start living-kc-update` |
| Redeploy the same commit | `FORCE=1 sh cities/kansas-city/deploy/update.sh` |
| Roll back | Revert the commit on main and push. The next image replaces the bad one. |
| Pause deploys | `systemctl stop living-kc-update.timer` |
| Logs | `docker compose logs -f app` in `/opt/living-kansas-city` |
