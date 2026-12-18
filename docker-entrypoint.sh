#!/bin/sh
set -e

# Started as root (the default), fix the ownership of the attachments folder once, then run
# everything else as the unprivileged "node" user. Older versions ran as root, so files they
# saved are root-owned; the chown hands them over on the first start after upgrading.
if [ "$(id -u)" = "0" ]; then
  if [ -n "$ATTACHMENTS_DIR" ]; then
    mkdir -p "$ATTACHMENTS_DIR"
    if [ "$(stat -c %u "$ATTACHMENTS_DIR")" != "$(id -u node)" ] || [ -n "$(find "$ATTACHMENTS_DIR" ! -user node -print -quit)" ]; then
      echo "Handing $ATTACHMENTS_DIR to the node user..."
      chown -R node:node "$ATTACHMENTS_DIR"
    fi
  fi
  exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi

echo "Running database migrations..."
node dist-server/db/migrate.js

echo "Bootstrapping admin account..."
node dist-server/db/bootstrapAdmin.js

echo "Starting server..."
exec "$@"
