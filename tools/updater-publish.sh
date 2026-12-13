#!/usr/bin/env bash
# Keeps the publish tree of Renown builds for SourceMod's Updater plugin and
# moves its channels. The tree is uploaded as it is to
# https://zeus.titan.tf/sm/renown/ (auto_update.inc's RENOWN_UPDATE_ROOT).
#
#   updater-publish.sh <root> add <build folder>   copy a tools/updater-pack.ts build into
#                                                  <root>/builds/<version>/ (immutable: the same
#                                                  version with other files is refused)
#   updater-publish.sh <root> set <channel> <version>
#                                                  put a build in test or stable
#   updater-publish.sh <root> promote              put test's build in stable
#   updater-publish.sh <root> rollback <channel>   put back the build the channel had before
#                                                  its current one
#   updater-publish.sh <root> status               each channel's build
#   updater-publish.sh <root> upload-list          every file to upload, in a safe order
#   updater-publish.sh <root> prune [keep]         delete builds no channel uses and the last
#                                                  <keep> (default 20) moves did not use
#
# A channel folder, <root>/<channel>/, holds a full copy of one build, because
# Updater downloads each file from its update file's own folder and the host is
# object storage, which has no folder links. Updater installs a channel's build
# whenever its version differs from the plugin's, so a rollback is just the old
# build copied back; nothing is rebuilt. Every move is a line in
# <root>/history/<channel>.log; <root>/channels.json says what each channel holds
# (both are public: versions and commits only).
#
# Upload in upload-list's order: builds and channel files first, each channel's
# renown.txt after its files, so a server never reads an update file whose files
# are not there yet. Files an older build had and the new one lacks may stay on
# the host: Updater only fetches what renown.txt lists. The host must not cache
# test/ and stable/ (builds/ never changes).
set -euo pipefail

die() { echo "updater-publish: $*" >&2; exit 1; }
[ $# -ge 2 ] || die "usage: updater-publish.sh <root> add|set|promote|rollback|status|prune ..."
root=$1; shift
cmd=$1; shift
mkdir -p "$root/builds" "$root/history"

valid_version() { [[ $1 =~ ^[0-9]{4}\.[0-9]{2}\.[0-9]{2}\.[0-9a-f]{10}$ ]]; }
valid_channel() { [ "$1" = test ] || [ "$1" = stable ]; }
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# The build a channel holds, or nothing.
current() {
	local file=$root/$1/renown.txt
	[ -f "$file" ] || return 0
	sed -n 's/^\t*"Latest"\t"\(.*\)"$/\1/p' "$file" | head -n 1
}

write_status() {
	local tmp=$root/.channels.json.$$ c v first=1
	{
		echo "{"
		for c in test stable; do
			v=$(current "$c")
			[ $first = 1 ] || echo ","
			first=0
			printf '\t"%s": %s' "$c" "$( [ -n "$v" ] && printf '"%s"' "$v" || echo null)"
		done
		printf '\n}\n'
	} > "$tmp"
	chmod 644 "$tmp"
	mv -f "$tmp" "$root/channels.json"
}

set_channel() { # channel version
	valid_channel "$1" || die "unknown channel $1 (test or stable)"
	valid_version "$2" || die "not a Renown build version: $2"
	[ -f "$root/builds/$2/renown.txt" ] || die "no build $2 in $root/builds"
	grep -qF "\"Latest\"	\"$2\"" "$root/builds/$2/renown.txt" || die "builds/$2/renown.txt is not version $2"
	local before; before=$(current "$1")
	if [ "$before" = "$2" ]; then echo "$1 already on $2"; return 0; fi
	local new=$root/.$1.new.$$ old=$root/.$1.old.$$
	rm -rf "$new" "$old"
	cp -R "$root/builds/$2" "$new"
	[ ! -e "$root/$1" ] || mv -T "$root/$1" "$old"
	mv -T "$new" "$root/$1"
	rm -rf "$old"
	echo "$(now) $2" >> "$root/history/$1.log"
	write_status
	echo "$1: ${before:-none} -> $2"
}

case $cmd in
add)
	[ $# = 1 ] || die "usage: add <build folder>"
	src=${1%/}
	[ -f "$src/renown.txt" ] && [ -f "$src/build.json" ] || die "$src is not a tools/updater-pack.ts build"
	version=${src##*/}
	valid_version "$version" || die "not a Renown build version: $version"
	grep -qF "\"Latest\"	\"$version\"" "$src/renown.txt" || die "$src/renown.txt is not version $version"
	if [ -d "$root/builds/$version" ]; then
		cmp -s "$src/build.json" "$root/builds/$version/build.json" || die "builds/$version exists with other files; a build never changes"
		echo "builds/$version is already there"
		exit 0
	fi
	tmp=$root/builds/.$version.$$
	rm -rf "$tmp"
	cp -R "$src" "$tmp"
	find "$tmp" -type d -exec chmod 755 {} +
	find "$tmp" -type f -exec chmod 644 {} +
	mv -T "$tmp" "$root/builds/$version"
	echo "added builds/$version"
	;;
set)
	[ $# = 2 ] || die "usage: set <channel> <version>"
	set_channel "$1" "$2"
	;;
promote)
	v=$(current test)
	[ -n "$v" ] || die "test points at no build"
	set_channel stable "$v"
	;;
rollback)
	[ $# = 1 ] || die "usage: rollback <channel>"
	valid_channel "$1" || die "unknown channel $1 (test or stable)"
	v=$(current "$1")
	[ -n "$v" ] || die "$1 points at no build"
	# The newest build in the history before the current one.
	prev=$(awk '{print $2}' "$root/history/$1.log" 2>/dev/null | grep -vxF "$v" | tail -n 1 || true)
	[ -n "$prev" ] || die "$1 has no earlier build to go back to"
	set_channel "$1" "$prev"
	;;
status)
	for c in test stable; do v=$(current "$c"); echo "$c ${v:-none}"; done
	;;
upload-list)
	cd "$root"
	find builds -type f ! -path '*/.*' | LC_ALL=C sort
	for c in test stable; do
		[ -d "$c" ] || continue
		find "$c" -type f ! -name renown.txt | LC_ALL=C sort
		[ ! -f "$c/renown.txt" ] || echo "$c/renown.txt"
	done
	for f in channels.json history/test.log history/stable.log; do [ ! -f "$f" ] || echo "$f"; done
	;;
prune)
	keep=${1:-20}
	[[ $keep =~ ^[0-9]+$ ]] || die "keep must be a number"
	used=$( { current test; current stable; for c in test stable; do [ -f "$root/history/$c.log" ] && tail -n "$keep" "$root/history/$c.log" | awk '{print $2}'; done; } | sort -u)
	for dir in "$root"/builds/*/; do
		[ -d "$dir" ] || continue
		v=$(basename "$dir")
		valid_version "$v" || continue
		echo "$used" | grep -qxF "$v" && continue
		rm -rf "$dir"
		echo "pruned builds/$v"
	done
	;;
*)
	die "unknown command $cmd"
	;;
esac
