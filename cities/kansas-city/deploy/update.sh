#!/bin/sh
# Pull-based deploy for Living Kansas City, run by a systemd timer on the server (living-kc-update.timer, every 5 minutes).
#
# GitHub Actions builds and publishes the image (.github/workflows/image.yml); this script only pulls. It deploys when the published
# :main image was built from a commit it has not deployed yet, installs new tiles when cities/kansas-city/tiles.env pins a new
# version, waits for the app to be healthy, and goes back to the last good image if it is not. Nothing on GitHub can reach this server.
#
#   sh cities/kansas-city/deploy/update.sh            deploy if there is something new
#   FORCE=1 sh cities/kansas-city/deploy/update.sh    redeploy the current :main
set -eu
D=${DIR:-/opt/living-kansas-city}; IMG=${IMAGE:-ghcr.io/benjaminmbrown/living-kansas-city}; STATE=$D/.deployed
cd "$D"
log() { echo "living-kc-update: $*"; }

docker pull -q "$IMG:main" >/dev/null
REV=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMG:main")
[ -n "$REV" ] || { log "the :main image has no revision label"; exit 1; }
PREV=$(cat "$STATE" 2>/dev/null || true)
if [ "$REV" = "$PREV" ] && [ -z "${FORCE:-}" ]; then exit 0; fi
git fetch -q origin
# the registry has once handed out an image that was days old as :main (2026-12-31): never go back to a commit that the running one already contains
if [ -n "$PREV" ] && [ -z "${FORCE:-}" ] && git merge-base --is-ancestor "$REV" "$PREV" 2>/dev/null; then log "the registry offers $REV, older than $PREV which is running: left alone"; exit 0; fi
log "deploying $REV (was ${PREV:-nothing})"

# the compose file and tiles.env must match the image, so check out the commit the image was built from
git checkout -q --detach "$REV"

# tiles: install when the pinned version differs from the installed one
. cities/kansas-city/tiles.env
WANT=$(echo "$CITY_FILE" | sed 's/.*-\([0-9a-f]*\)\.tar$/\1/')
if ! grep -q "\"v\":\"$WANT\"" web/public/city/meta.json 2>/dev/null; then log "installing tiles $CITY_FILE"; CITY=kansas-city sh tools/get-city.sh && rm -f "release/$CITY_FILE"; fi

up() {  # run the app from one exact image
  docker tag "$IMG:sha-$1" "living-kansas-city:live"
  docker compose up -d --no-build --remove-orphans app
}
healthy() {
  for i in $(seq 1 30); do
    s=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null || echo none)
    [ "$s" = healthy ] && return 0; sleep 5
  done; return 1
}

docker pull -q "$IMG:sha-$REV" >/dev/null
up "$REV"
if healthy; then
  echo "$REV" > "$STATE"; docker image prune -f >/dev/null
  log "live at $REV"; curl -fsS localhost:8787/api/health >/dev/null && log "health ok"
else
  log "UNHEALTHY at $REV"; docker compose logs --tail 40 app || true
  if [ -n "$PREV" ]; then log "rolling back to $PREV"; git checkout -q --detach "$PREV"; up "$PREV"; healthy && log "rolled back, live at $PREV" || log "ROLLBACK ALSO UNHEALTHY"; fi
  exit 1
fi
