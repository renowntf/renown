#!/bin/sh
# Puts the TF2 files (Valve's models, sounds, fonts and art) in place in this
# checkout. They are not in git: manifest.txt lists each path with its SHA-256,
# and the bytes come from a store laid out as <store>/objects/<sha256>.
#
#   sh tools/tf-assets/fetch.sh [store] [prefix]
#
# The store is the first argument, else $RENOWN_TF_ASSETS, else
# /srv/renown-tf-assets. With a prefix (such as game/), only the files under it
# are put in place: the game VM and the TF2 test runner need the popfiles and
# nav meshes, not the site's models. Files that already match are left alone.
# Exits 1 if any file is still missing or different afterwards.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
store=${1:-${RENOWN_TF_ASSETS:-/srv/renown-tf-assets}}
prefix=${2:-}

if [ ! -d "$store/objects" ]; then
	echo "tf-assets: no store at $store (pass a path or set RENOWN_TF_ASSETS)" >&2
	exit 1
fi

# The manifest lines under the prefix (all of them without one).
manifest=$(mktemp)
trap 'rm -f "$manifest"' EXIT
awk -v p="$prefix" 'p == "" || index(substr($0, 67), p) == 1' "$here/manifest.txt" >"$manifest"

cd "$root"
total=$(grep -c . "$manifest" || true)
if [ "$total" = 0 ]; then
	echo "tf-assets: no manifest line under '$prefix'" >&2
	exit 1
fi

# Paths that are missing or differ, with the SHA-256 they should have.
stale() {
	sha256sum -c --quiet "$manifest" 2>/dev/null | sed -n 's/: FAILED.*$//p' |
		awk 'NR == FNR { bad[$0] = 1; next } (substr($0, 67) in bad) { print $1, substr($0, 67) }' - "$manifest"
}

copied=0
list=$(stale)
if [ -n "$list" ]; then
	while read -r sum path; do
		if [ -f "$store/objects/$sum" ]; then
			mkdir -p "$(dirname "$path")"
			rm -f "$path"
			cp "$store/objects/$sum" "$path"
			copied=$((copied + 1))
		else
			echo "tf-assets: store has no $sum for $path" >&2
		fi
	done <<EOF
$list
EOF
fi

left=$(stale)
if [ -n "$left" ]; then
	echo "$left" | sed 's/^/tf-assets: still wrong: /' >&2
	echo "tf-assets: $(echo "$left" | grep -c .) of $total files missing or different" >&2
	exit 1
fi
echo "tf-assets: $total files in place ($copied copied from $store)"
