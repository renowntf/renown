#!/bin/sh
# Records TF2 files in manifest.txt and copies their bytes into a store, so
# fetch.sh can put them back. Reads repo-relative paths on stdin, one per line;
# the manifest becomes exactly that list.
#
# Add or change a file (it must already be in place in this checkout):
#   { cut -c67- tools/tf-assets/manifest.txt; echo apps/web/public/assets/tf2/new.webp; } |
#     sh tools/tf-assets/pack.sh /srv/renown-tf-assets
#
# Then commit manifest.txt and copy the new store objects to the build machines
# (sync.sh) before the commit ships.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
store=${1:?usage: pack.sh <store> < paths}
mkdir -p "$store/objects"
store=$(cd "$store" && pwd)

cd "$root"
paths="$here/paths.tmp"
sums="$here/manifest.txt.tmp"
trap 'rm -f "$paths" "$sums"' EXIT
grep . | LC_ALL=C sort -u >"$paths"

bad=0
while IFS= read -r path; do
	[ -f "$path" ] || { echo "pack: $path is not in this checkout" >&2; bad=1; }
done <"$paths"
unruled=$(grep -vEf "$here/rules.txt" "$paths" || true)
if [ -n "$unruled" ]; then
	echo "$unruled" | sed 's/^/pack: matches no line of rules.txt, git would track it: /' >&2
	bad=1
fi
[ "$bad" = 0 ] || exit 1

# One sha256sum for every file; "<sum> *<path>" on some systems, "<sum>  <path>" on others.
tr '\n' '\0' <"$paths" | xargs -0 sha256sum -- | sed 's/^\([0-9a-f]\{64\}\) [ *]/\1  /' >"$sums"
[ "$(grep -c . "$sums")" = "$(grep -c . "$paths")" ] || { echo "pack: sha256sum missed files" >&2; exit 1; }

copied=0
while read -r sum path; do
	if [ ! -f "$store/objects/$sum" ]; then
		cp "$path" "$store/objects/$sum"
		copied=$((copied + 1))
	fi
done <"$sums"
mv "$sums" "$here/manifest.txt"
echo "pack: $(grep -c . "$here/manifest.txt") files in manifest.txt, $copied new in $store"
