#!/bin/sh
# Runs the game as an ordinary user that owns /data. Unraid's own files belong
# to 99:100 (nobody:users), so those are the defaults.
set -e
if [ "$(id -u)" = "0" ]; then
  PUID="${PUID:-99}"
  PGID="${PGID:-100}"
  mkdir -p "$DATA_DIR"
  chown -R "$PUID:$PGID" "$DATA_DIR"
  exec su-exec "$PUID:$PGID" "$@"
fi
exec "$@"
