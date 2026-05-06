#!/bin/sh
# Install this fork into the local openclaw runtime, working around two
# bugs in `openclaw plugins install`:
#   1. git+ssh:// specs are rejected ("URLs are not allowed"), even though
#      the help text claims to support them. So we install from a local
#      path instead.
#   2. Local-path install copies files but does not run `npm install`, so
#      runtime deps (zod, qrcode-terminal) are missing. We install them
#      after the fact in the install dir, which also clobbers the
#      openclaw peerDependency symlink — so we recreate that too.
#
# Run from the repo root: ./scripts/install-locally.sh
# Requires: openclaw CLI on PATH; openclaw installed at /opt/homebrew/lib/node_modules/openclaw

set -eu

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL_DIR="${HOME}/.openclaw/extensions/openclaw-weixin"
OPENCLAW_GLOBAL="/opt/homebrew/lib/node_modules/openclaw"

echo "==> openclaw plugins install --force --pin"
openclaw plugins install "$REPO_DIR" --force --pin

echo "==> npm install runtime deps in $INSTALL_DIR"
cd "$INSTALL_DIR"
npm install --omit=dev --no-save --no-audit --no-fund --ignore-scripts \
  qrcode-terminal@0.12.0 zod@^4.3.6

echo "==> recreate openclaw peerDependency symlink"
ln -sfn "$OPENCLAW_GLOBAL" "$INSTALL_DIR/node_modules/openclaw"

echo "==> openclaw gateway restart"
openclaw gateway restart

echo "==> done. Tail the log to confirm:"
echo "    tail -f ~/.openclaw/logs/gateway.log | grep -E 'weixin|http server listening'"
