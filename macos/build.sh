#!/bin/bash
# Build a local Mac test app in a fresh directory. Leave existing installations alone.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d "${TMPDIR:-/tmp}/pop-out-mac.XXXXXXXX")
app="$out/pop_OUT Mac.app"
assets="$app/Contents/Resources"
mkdir -p "$assets" "$app/Contents/MacOS" "$out/AppIcon.iconset"
cp desktop/ui/{style.css,pip-sprites.png} macos/bridge.js LICENSE "$assets/"
# A single local script avoids module fetches from file://.
extension/node_modules/.bin/esbuild desktop/ui/app.mjs --bundle --format=esm \
  --banner:js='(async () => {' --footer:js='})();' --outfile="$assets/app.js"
sed -e 's@<script type="module" src="app.mjs"></script>@<script defer src="bridge.js"></script><script defer src="app.js"></script>@' \
    -e "s@<title>@<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'\"><title>@" \
    desktop/ui/index.html > "$assets/index.html"

for size in 16 32 128 256; do
  for scale in 1 2; do
    suffix=''
    if [[ $scale == 2 ]]; then suffix='@2x'; fi
    sips -Z "$((size * scale))" desktop/src-tauri/icons/icon.png \
      --out "$out/AppIcon.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
  done
done
iconutil -c icns "$out/AppIcon.iconset" -o "$assets/AppIcon.icns"
version=$(node -p "require('./desktop/package.json').version")
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>pop_OUT Mac</string>
  <key>CFBundleExecutable</key><string>PopOutMac</string>
  <key>CFBundleIdentifier</key><string>io.github.adnanbkz.popout.mac.test</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMultipleInstancesProhibited</key><true/>
</dict></plist>
PLIST
xcrun swiftc -swift-version 6 -O macos/main.swift -o "$app/Contents/MacOS/PopOutMac"
codesign --sign - --force "$app"
codesign --verify --strict "$app"
echo "$app"
