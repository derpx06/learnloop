#!/usr/bin/env bash
# Rebuild and restart the deployed app WITHOUT breaking the live site. Run it ON the server:
#   bash ~/native/scripts/server-rebuild.sh
#
# `pnpm build` in place rewrites .next while `next start` is serving from it: for the whole build every
# page loads unstyled (its CSS/JS chunks 500), and a server that is not restarted afterwards keeps asking
# for chunks that no longer exist. So: build in a hard-linked copy of the app (instant, no extra disk for
# sources and node_modules), and only when that build succeeds swap the folders and restart (~2s down).
# A failed build leaves the live site untouched. Two rebuilds never run at once.
set -euo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"
NEW="$APP.build" OLD="$APP.old"

exec 9>"/tmp/$(basename "$APP")-rebuild.lock"
flock -n 9 || { echo "another rebuild is running"; exit 1; }

echo "== copying $APP -> $NEW (hard links)"
rm -rf "$NEW"
cp -al "$APP" "$NEW"
rm -rf "$NEW/.next"

echo "== building (the live site keeps serving the current build)"
(cd "$NEW" && pnpm build)
test -f "$NEW/.next/BUILD_ID" || { echo "build produced no BUILD_ID; live site untouched"; exit 1; }

echo "== swapping in the new build"
sudo systemctl stop vortexa
rm -rf "$OLD"
mv "$APP" "$OLD"
mv "$NEW" "$APP"
sudo systemctl start vortexa
echo "live: build $(cat "$APP/.next/BUILD_ID"); previous app kept in $OLD (rollback: stop, swap back, start)"

bash "$APP/scripts/server-check.sh"
