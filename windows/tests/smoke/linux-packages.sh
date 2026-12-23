#!/usr/bin/env bash
# Installs the Linux packages and looks at what they leave: first the .deb of version 0.3.0 and then
# this one over it, as somebody who already had pop_OUT does. It installs and removes programs with
# sudo, so it only runs on a computer made for tests.
#
#   tests/smoke/linux-packages.sh NEW.deb NEW.rpm OLD.deb OLD.rpm
set -Eeuo pipefail

if [[ ${CI:-} != true && ${SMOKE_HERE:-} != yes ]]; then
  echo 'This installs and removes programs with sudo. If that is what you want, set SMOKE_HERE=yes.' >&2
  exit 2
fi
if [[ $# -ne 4 ]]; then
  echo "Usage: $0 NEW.deb NEW.rpm OLD.deb OLD.rpm" >&2
  exit 2
fi

new_deb=$(realpath "$1"); new_rpm=$(realpath "$2"); old_deb=$(realpath "$3"); old_rpm=$(realpath "$4")
out=${SMOKE_OUT:-smoke-out}
mkdir -p "$out"
exec > >(tee "$out/linux-packages.log") 2>&1
trap 'echo "FAILED at line $LINENO: $BASH_COMMAND"' ERR

fail() { echo "FAILED: $*"; exit 1; }
ok() { echo "  ok: $*"; }
same() { [[ "$2" == "$3" ]] || fail "$1: \"$2\" is not \"$3\""; ok "$1 ($2)"; }

# Everything pop_OUT 0.3.0 installs and people may depend on, by its place.
places=(
  /usr/bin/pop-out-desktop
  /usr/share/applications/pop_OUT.desktop
  /usr/share/icons/hicolor/32x32/apps/pop-out-desktop.png
  /usr/share/icons/hicolor/128x128/apps/pop-out-desktop.png
  /usr/share/icons/hicolor/256x256/apps/pop-out-desktop.png
  /usr/share/icons/hicolor/512x512/apps/pop-out-desktop.png
  /usr/share/doc/pop-out/THIRD_PARTY_NOTICES.md
  /usr/share/doc/pop-out/THIRD_PARTY_LICENSES.md
)

echo 'The .deb'
name=$(dpkg-deb --field "$new_deb" Package)
same 'the package has the same name, so it replaces the old one' "$name" "$(dpkg-deb --field "$old_deb" Package)"
sudo apt-get install --yes --no-install-recommends "$old_deb"
# dpkg does not fetch the libraries the new one asks for; apt does that right after.
sudo dpkg --install "$new_deb" || sudo apt-get install --yes --no-install-recommends --fix-broken
same 'the new one is installed' \
  "$(dpkg-query --show --showformat='${Status} ${Version}' "$name")" \
  "install ok installed $(dpkg-deb --field "$new_deb" Version)"
for place in "${places[@]}" /usr/share/doc/pop-out/copyright /usr/share/doc/pop-out/OFL.txt; do
  same "$place belongs to it alone" "$(dpkg-query --search "$place")" "$name: $place"
done
[[ -x /usr/bin/pop-out-desktop ]] || fail 'the program cannot be run'
if ldd /usr/bin/pop-out-desktop | grep 'not found'; then fail 'the package does not ask for every library it needs'; fi
ok 'the system has every library the program needs'
# The one that draws the icon in the panel is only opened when there is a panel, so ldd does not see it.
[[ $(dpkg-deb --field "$new_deb" Depends) == *appindicator* ]] || fail 'the .deb does not ask for the library of the panel icon'
ok 'and the one for the icon in the panel'
desktop-file-validate /usr/share/applications/pop_OUT.desktop
grep --quiet '^Exec=pop-out-desktop' /usr/share/applications/pop_OUT.desktop || fail 'the launcher opens something else'
ok 'the launcher is correct'

echo 'The .rpm'
query() { rpm --query --package --nosignature "$@"; }
same 'the package has the same name' "$(query --queryformat '%{NAME}' "$new_rpm")" "$(query --queryformat '%{NAME}' "$old_rpm")"
files=$(query --list "$new_rpm")
for place in "${places[@]}" /usr/share/licenses/pop-out/LICENSE /usr/share/doc/pop-out/OFL.txt; do
  grep --quiet --line-regexp --fixed-strings "$place" <<<"$files" || fail "the .rpm has no $place"
done
[[ $(query --requires "$new_rpm") == *appindicator* ]] || fail 'the .rpm does not ask for the library of the panel icon'
ok "it carries all of it (${#places[@]} places and its licenses)"

echo 'Passed'
