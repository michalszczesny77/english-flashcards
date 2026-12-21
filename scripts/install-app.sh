#!/usr/bin/env bash
# Tworzy w ~/Applications aplikacje "angfiszki", zeby dalo sie ja znalezc
# w Spotlight (cmd+spacja -> angfiszki) i odpalic bez terminala.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="${1:-$HOME/Applications/angfiszki.app}"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>angfiszki</string>
  <key>CFBundleDisplayName</key><string>angfiszki</string>
  <key>CFBundleExecutable</key><string>angfiszki</string>
  <key>CFBundleIdentifier</key><string>local.angielski.fiszki</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST

cat > "$APP/Contents/MacOS/angfiszki" <<LAUNCHER
#!/bin/bash
exec "$ROOT/scripts/start.sh"
LAUNCHER

chmod +x "$APP/Contents/MacOS/angfiszki"

# Bez przebudowania indeksu Spotlight nowa apka potrafi sie nie pokazac od razu.
touch "$APP"
mdimport "$APP" >/dev/null 2>&1 || true

echo "gotowe: $APP"
echo "szukaj w Spotlight: angfiszki"
