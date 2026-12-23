#!/usr/bin/env bash
# Installs the Linux packages and looks at what they leave: first the .deb of version 0.3.0 and then
# this one over it, as somebody who already had pop_OUT does. It installs and removes programs with
# sudo, so it only runs on a computer made for tests. What is wrong is told and it goes on, so that one
# run tells everything; it only stops when the new package cannot be installed.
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
unpacked=$(mktemp -d)
trap 'rm -rf "$unpacked"' EXIT
trap 'tell "line $LINENO: $BASH_COMMAND"' ERR

wrong=0
# GitHub shows the lines that start with ::error on the page of the run.
tell() { echo "  FAILED: $*"; if [[ ${GITHUB_ACTIONS:-} == true ]]; then echo "::error title=linux-packages::$*"; fi; }
fail() { tell "$@"; wrong=$((wrong + 1)); }
ok() { echo "  ok: $*"; }
same() { if [[ "$2" == "$3" ]]; then ok "$1 ($2)"; else fail "$1: \"$2\" is not \"$3\""; fi; }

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
sudo apt-get install --yes --no-install-recommends "$old_deb" || fail 'version 0.3.0 cannot be installed'
# dpkg does not fetch the libraries the new one asks for; apt does that right after.
sudo dpkg --install "$new_deb" || sudo apt-get install --yes --no-install-recommends --fix-broken
same 'the package is installed' \
  "$(dpkg-query --show --showformat='${Status} ${Version}' "$name")" \
  "install ok installed $(dpkg-deb --field "$new_deb" Version)"
# The version does not tell them apart until it is raised for a release: the program does.
dpkg-deb --extract "$new_deb" "$unpacked"
if cmp /usr/bin/pop-out-desktop "$unpacked/usr/bin/pop-out-desktop"; then ok 'and it is the new one'; else fail 'the program installed is not the one of the new package'; fi
for place in "${places[@]}" /usr/share/doc/pop-out/copyright /usr/share/doc/pop-out/OFL.txt; do
  same "$place belongs to it alone" "$(dpkg-query --search "$place" || true)" "$name: $place"
done
if [[ -x /usr/bin/pop-out-desktop ]]; then ok 'the program can be run'; else fail 'the program cannot be run'; fi
if ldd /usr/bin/pop-out-desktop | grep 'not found'; then
  fail 'the package does not ask for every library it needs'
else
  ok 'the system has every library the program needs'
fi
# The one that draws the icon in the panel is only opened when there is a panel, so ldd does not see it.
asks=$(dpkg-deb --field "$new_deb" Depends)
if [[ $asks == *appindicator* ]]; then ok 'and the one for the icon in the panel'; else fail "the .deb does not ask for the library of the panel icon, only for: $asks"; fi
launcher=/usr/share/applications/pop_OUT.desktop
if desktop-file-validate "$launcher" && grep --quiet '^Exec=pop-out-desktop' "$launcher"; then
  ok 'the launcher is correct'
else
  fail 'the launcher is not correct:'
  cat "$launcher" || true
fi

echo 'The .rpm'
query() { rpm --query --package --nosignature "$@"; }
same 'the package has the same name' "$(query --queryformat '%{NAME}' "$new_rpm")" "$(query --queryformat '%{NAME}' "$old_rpm")"
files=$(query --list "$new_rpm")
for place in "${places[@]}" /usr/share/licenses/pop-out/LICENSE /usr/share/doc/pop-out/OFL.txt; do
  if grep --quiet --line-regexp --fixed-strings "$place" <<<"$files"; then ok "it has $place"; else fail "the .rpm has no $place"; fi
done
asks=$(query --requires "$new_rpm" | paste --serial --delimiters=' ')
if [[ $asks == *appindicator* ]]; then ok 'it asks for the library of the panel icon'; else fail "the .rpm does not ask for the library of the panel icon, only for: $asks"; fi

if ((wrong > 0)); then echo "FAILED: $wrong of the things above"; exit 1; fi
echo 'Passed'
