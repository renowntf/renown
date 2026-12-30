#!/bin/bash
# Packs and cleans up the run recordings of the Renown game servers (renowntf/renown#290). Source:
# infra/game-server/ in the Renown repo, installed as /srv/renown/demo-store.sh by install-demos.sh. The timer
# renown-demos.timer runs it every 15 min as the user tf2, at the lowest CPU and disk priority.
#
#   demo-store.sh          pack finished recordings, then delete by age and by size
#   demo-store.sh --list   what is stored, oldest first; changes nothing
#
# The plugin (scripting/renown/demos.inc) writes /srv/tf2/<instance>/tf/demos/renown-<date>-<time>__<server>
# __<map>__<mission>.dem. A file is finished when it has not changed for DEMOS_IDLE s and no process has it open.
# It is packed to DEMOS_STORE/<name>.dem.zst, read back, and only then is the first file deleted.
# Deleted, oldest first: everything older than DEMOS_DAYS days; more while all recordings together are over
# DEMOS_CAP_MB; more while the disk has less than DEMOS_FREE_MB free. Only files with exactly the plugin's name
# pattern, directly in those folders, are ever read or deleted. A file still being recorded is never touched.
# Log: journalctl -u renown-demos. A run that changes nothing logs nothing.
set -u
export LC_ALL=C
T=${DEMOS_TF2:-/srv/tf2}; STORE=${DEMOS_STORE:-/srv/renown-demos}
CAP_MB=${DEMOS_CAP_MB:-20480}; FREE_MB=${DEMOS_FREE_MB:-15360}; DAYS=${DEMOS_DAYS:-365}; IDLE=${DEMOS_IDLE:-600}
PART='[a-z0-9_-]+'
NAME="^renown-[0-9]{8}-[0-9]{6}__${PART}__${PART}__${PART}\.dem"

say() { echo "demos: $*"; }
die() { echo "demos: $*" >&2; exit 1; }
for n in "$CAP_MB" "$FREE_MB" "$DAYS" "$IDLE"; do [[ $n =~ ^[0-9]+$ ]] || die "not a whole number: $n"; done
[ -d "$STORE" ] && [ ! -L "$STORE" ] || die "no folder $STORE (install-demos.sh makes it)"

# Our own plain files in one folder, as "<mtime> <bytes> <path>". $2 is what follows .dem in the name.
ours() {
	local f b
	[ -d "$1" ] && [ ! -L "$1" ] || return 0
	for f in "$1"/renown-*; do
		b=${f##*/}
		[[ $b =~ ${NAME}$2$ ]] && [ -f "$f" ] && [ ! -L "$f" ] && stat -c '%Y %s %n' "$f" 2>/dev/null
	done
	return 0
}
is_open() {
	[ -n "$(find /proc/[0-9]*/fd -maxdepth 1 -lname "$(readlink -f "$1")" -print -quit 2>/dev/null)" ]
}
# Finished recordings that are not packed yet.
finished() {
	local d m s f now; now=$(date +%s)
	for d in "$T"/*/tf/demos; do
		ours "$d" ''
	done | while read -r m s f; do
		[ $(( now - m )) -ge "$IDLE" ] && ! is_open "$f" && echo "$m $s $f"
	done
	return 0
}
stored() { ours "$STORE" '\.zst'; }
free_mb() { df -Pm "$STORE" | awk 'NR==2 {print $4}'; }

if [ "${1:-}" = --list ]; then
	stored | sort -n | while read -r m s f; do echo "$(date -d "@$m" '+%F %H:%M') $(( s / 1048576 )) MB ${f##*/}"; done
	exit 0
fi
[ $# = 0 ] || die "usage: demo-store.sh [--list]"

exec 9> "$STORE/.lock" || die "cannot write in $STORE"
flock -n 9 || exit 75
# What a stopped run left half packed. The lock says no other run is packing.
for f in "$STORE"/.packing-*.tmp; do [ -f "$f" ] && [ ! -L "$f" ] && rm -f -- "$f"; done

bad=0; packed=0; before=0; after=0
while read -r m s f; do
	b=${f##*/}; out=$STORE/$b.zst; tmp=$STORE/.packing-$b.tmp
	if [ -e "$out" ]; then
		# Packed by a run that stopped before it deleted the first file.
		if zstd -dcq -- "$out" 2>/dev/null | cmp -s - "$f"; then rm -f -- "$f"; continue; fi
		say "kept $f: $out exists and is another recording"; bad=1; continue
	fi
	if zstd -q -10 -T1 -c -- "$f" > "$tmp" && zstd -dcq < "$tmp" | cmp -s - "$f" \
		&& touch -r "$f" "$tmp" && mv -n -- "$tmp" "$out" && [ -f "$out" ]; then
		rm -f -- "$f"
		packed=$(( packed + 1 )); before=$(( before + s )); after=$(( after + $(stat -c %s "$out") ))
	else
		rm -f -- "$tmp"; say "could not pack $f, it stays as it is"; bad=1
	fi
done < <(finished | sort -n)
[ $packed = 0 ] || say "packed $packed, $(( before / 1048576 )) MB to $(( after / 1048576 )) MB"

now=$(date +%s); total=0; count=0; gone=0; list=()
while read -r m s f; do list+=("$m $s $f"); total=$(( total + s )); count=$(( count + 1 )); done < <({ stored; finished; } | sort -n)
for line in ${list[@]+"${list[@]}"}; do
	read -r m s f <<< "$line"
	if [ $(( now - m )) -gt $(( DAYS * 86400 )) ]; then why="older than $DAYS days"
	elif [ $total -gt $(( CAP_MB * 1048576 )) ]; then why="over $CAP_MB MB"
	elif [ "$(free_mb)" -lt "$FREE_MB" ]; then why="less than $FREE_MB MB free on the disk"
	else break; fi
	rm -f -- "$f" && [ ! -e "$f" ] || { say "could not delete $f"; bad=1; continue; }
	say "deleted ${f##*/} ($why)"
	total=$(( total - s )); gone=$(( gone + 1 ))
done
[ $packed = 0 ] && [ $gone = 0 ] || say "$(( count - gone )) recordings, $(( total / 1048576 )) of $CAP_MB MB, $(free_mb) MB free on the disk"
exit $bad
