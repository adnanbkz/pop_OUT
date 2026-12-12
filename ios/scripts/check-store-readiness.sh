#!/bin/bash
# Checks the things App Store Connect rejects on upload, so CI finds them first.
# Usage: ios/scripts/check-store-readiness.sh path/to/PopOut.app
# Uses only tools that ship with macOS (plutil, sips). Exits 1 and lists every problem.
set -uo pipefail

APP="${1:?usage: check-store-readiness.sh path/to/PopOut.app}"
IOS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
problems=0

fail() { echo "FAIL: $1"; problems=$((problems + 1)); }
pass() { echo "ok:   $1"; }

# App Store Connect refuses icons with an alpha channel (ITMS-90717).
for icon in "$IOS_DIR"/PopOut/Assets.xcassets/AppIcon.appiconset/*.png; do
  if sips -g hasAlpha "$icon" | grep -q "hasAlpha: no"; then
    pass "icon has no alpha: $(basename "$icon")"
  else
    fail "icon has an alpha channel: $icon"
  fi
done

if [ "$problems" -gt 0 ]; then
  echo "$problems problem(s) found."
  exit 1
fi
echo "Store readiness checks passed."
