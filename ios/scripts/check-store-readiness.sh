#!/bin/bash
# Checks the things App Store Connect rejects on upload, so CI finds them first.
# Usage: ios/scripts/check-store-readiness.sh path/to/Release-iphonesimulator/PopOut.app (a Release build)
# Uses only tools that ship with macOS (plutil, PlistBuddy, sips). Exits 1 and lists every problem.
set -uo pipefail

APP="${1:?usage: check-store-readiness.sh path/to/PopOut.app}"
IOS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
problems=0

fail() { echo "FAIL: $1"; problems=$((problems + 1)); }
pass() { echo "ok:   $1"; }

# App Store Connect refuses icons with an alpha channel (ITMS-90717).
for icon in "$IOS_DIR"/PopOut/Assets.xcassets/AppIcon.appiconset/*.png; do
  if sips -g hasAlpha "$icon" | grep "hasAlpha: no" >/dev/null; then
    pass "icon has no alpha: $(basename "$icon")"
  else
    fail "icon has an alpha channel: $icon"
  fi
done

# Every bundle needs a privacy manifest; the app must give a reason for UserDefaults (ITMS-91053).
for bundle in "$APP" "$APP"/PlugIns/*.appex; do
  manifest="$bundle/PrivacyInfo.xcprivacy"
  name="$(basename "$bundle")"
  if [ ! -f "$manifest" ]; then
    fail "no PrivacyInfo.xcprivacy in $name"
  elif ! plutil -lint -s "$manifest"; then
    fail "PrivacyInfo.xcprivacy in $name is not a valid plist"
  elif [ "$(plutil -extract NSPrivacyTracking raw "$manifest")" != "false" ]; then
    fail "$name: NSPrivacyTracking must be false"
  else
    pass "privacy manifest in $name"
  fi
done
declares_defaults=no
count="$(plutil -extract NSPrivacyAccessedAPITypes raw "$APP/PrivacyInfo.xcprivacy" 2>/dev/null || echo 0)"
for ((i = 0; i < count; i++)); do
  type="$(plutil -extract "NSPrivacyAccessedAPITypes.$i.NSPrivacyAccessedAPIType" raw "$APP/PrivacyInfo.xcprivacy")"
  reason="$(plutil -extract "NSPrivacyAccessedAPITypes.$i.NSPrivacyAccessedAPITypeReasons.0" raw "$APP/PrivacyInfo.xcprivacy")"
  [ "$type" = "NSPrivacyAccessedAPICategoryUserDefaults" ] && [ "$reason" = "CA92.1" ] && declares_defaults=yes
done
if [ "$declares_defaults" = yes ]; then
  pass "app declares UserDefaults with reason CA92.1"
else
  fail "app privacy manifest does not declare UserDefaults with reason CA92.1"
fi

# Screen Time shielding only authorizes on a device when the app is signed with Family Controls.
ENTITLEMENTS="$IOS_DIR/PopOut/PopOut.entitlements"
PBXPROJ="$IOS_DIR/PopOut.xcodeproj/project.pbxproj"
if [ "$(/usr/libexec/PlistBuddy -c "Print :com.apple.developer.family-controls" "$ENTITLEMENTS" 2>/dev/null)" = "true" ] \
    && [ "$(grep -c 'CODE_SIGN_ENTITLEMENTS = PopOut/PopOut.entitlements;' "$PBXPROJ")" -eq 2 ]; then
  pass "app is signed with the Family Controls entitlement (Debug and Release)"
else
  fail "PopOut.entitlements must enable family-controls and both app configurations must use it"
fi
# The monitor extension lifts shields when a session ends while the app is closed. It touches
# Screen Time too, so it needs the same entitlement (and its own approval from Apple).
MONITOR_ENTITLEMENTS="$IOS_DIR/PopOutMonitor/PopOutMonitor.entitlements"
if [ -d "$APP/PlugIns/PopOutMonitor.appex" ] \
    && [ "$(/usr/libexec/PlistBuddy -c "Print :com.apple.developer.family-controls" "$MONITOR_ENTITLEMENTS" 2>/dev/null)" = "true" ] \
    && [ "$(grep -c 'CODE_SIGN_ENTITLEMENTS = PopOutMonitor/PopOutMonitor.entitlements;' "$PBXPROJ")" -eq 2 ]; then
  pass "PopOutMonitor.appex is embedded and signed with Family Controls (Debug and Release)"
else
  fail "PopOutMonitor.appex must be embedded and both its configurations must use PopOutMonitor.entitlements"
fi

# The layout is phone-only and portrait. Declaring iPad without all four orientations fails
# validation (ITMS-90474), so every bundle must say iPhone only.
for bundle in "$APP" "$APP"/PlugIns/*.appex; do
  family="$(plutil -extract UIDeviceFamily json -o - "$bundle/Info.plist" 2>/dev/null)"
  if [ "$family" = "[1]" ]; then
    pass "$(basename "$bundle") is iPhone only"
  else
    fail "$(basename "$bundle") UIDeviceFamily is ${family:-missing}, expected [1]"
  fi
done

# iOS (per-app Language setting) and the App Store only offer languages the bundle declares.
localizations="$(plutil -extract CFBundleLocalizations json -o - "$APP/Info.plist" 2>/dev/null)"
for lang in en es zh-Hans ar fr; do
  if [[ "$localizations" == *"\"$lang\""* ]] && [ -d "$APP/$lang.lproj" ]; then
    pass "app is localized for $lang"
  else
    fail "app does not declare $lang in CFBundleLocalizations or has no $lang.lproj"
  fi
done

# An empty launch colour shows a white screen before the dark default theme appears.
launch_color="$(plutil -extract UILaunchScreen.UIColorName raw "$APP/Info.plist" 2>/dev/null)"
if [ -n "$launch_color" ] && [ -d "$IOS_DIR/PopOut/Assets.xcassets/$launch_color.colorset" ]; then
  pass "launch screen uses the $launch_color colour"
else
  fail "UILaunchScreen.UIColorName must name a colour set in Assets.xcassets"
fi

# Screenshot launch arguments (-popout-demo-stats replaces real stats) must stay in Debug builds.
executable="$(plutil -extract CFBundleExecutable raw "$APP/Info.plist" 2>/dev/null)"
if LC_ALL=C grep -a -F -- "-popout-demo-stats" "$APP/$executable" >/dev/null; then
  fail "screenshot launch arguments are compiled into $executable (expected only in Debug)"
else
  pass "no screenshot launch arguments in $executable"
fi

# Versions come from the project's MARKETING_VERSION and CURRENT_PROJECT_VERSION only, so the
# app and its widget always match (App Store Connect rejects an extension whose version differs).
for plist in "$IOS_DIR/PopOut/Info.plist" "$IOS_DIR/PopOutWidgets/Info.plist" "$IOS_DIR/PopOutMonitor/Info.plist"; do
  # The plists must hold the literal text $(MARKETING_VERSION), so single quotes are intended.
  # shellcheck disable=SC2016
  if [ "$(plutil -extract CFBundleShortVersionString raw "$plist")" = '$(MARKETING_VERSION)' ] \
      && [ "$(plutil -extract CFBundleVersion raw "$plist")" = '$(CURRENT_PROJECT_VERSION)' ]; then
    pass "$(basename "$(dirname "$plist")")/Info.plist reads its version from the build settings"
  else
    fail "$plist must use \$(MARKETING_VERSION) and \$(CURRENT_PROJECT_VERSION)"
  fi
done
marketing="$(grep -m1 -o 'MARKETING_VERSION = [^;]*' "$PBXPROJ" | sed 's/MARKETING_VERSION = //')"
for bundle in "$APP" "$APP"/PlugIns/*.appex; do
  short="$(plutil -extract CFBundleShortVersionString raw "$bundle/Info.plist" 2>/dev/null)"
  build="$(plutil -extract CFBundleVersion raw "$bundle/Info.plist" 2>/dev/null)"
  if [ "$short" = "$marketing" ] && [[ "$build" =~ ^[0-9]+$ ]]; then
    pass "$(basename "$bundle") is version $short ($build)"
  else
    fail "$(basename "$bundle") is version '$short' ($build), expected $marketing with a numeric build"
  fi
done
app_build="$(plutil -extract CFBundleVersion raw "$APP/Info.plist")"
for appex in "$APP"/PlugIns/*.appex; do
  if [ "$(plutil -extract CFBundleVersion raw "$appex/Info.plist")" != "$app_build" ]; then
    fail "$(basename "$appex")'s build number differs from the app's"
  fi
done

# The app makes no network calls and uses no encryption of its own; saying so up front stops
# App Store Connect asking the export-compliance question on every build.
if [ "$(plutil -extract ITSAppUsesNonExemptEncryption raw "$APP/Info.plist" 2>/dev/null)" = "false" ]; then
  pass "export compliance answered (ITSAppUsesNonExemptEncryption = false)"
else
  fail "ITSAppUsesNonExemptEncryption must be false in PopOut/Info.plist"
fi

if [ "$problems" -gt 0 ]; then
  echo "$problems problem(s) found."
  exit 1
fi
echo "Store readiness checks passed."
