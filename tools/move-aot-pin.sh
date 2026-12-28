#!/usr/bin/env bash
# Moves the Attack on Teufort pin to a newer commit of AOT:
#
#   bash tools/move-aot-pin.sh <AOT commit>
#
# Writes tools/aot.lock.json, and the commit the robot roster says it was read
# from (AOT_ROSTER_COMMIT, which aot-robots.test.ts compares with the pin).
# The roster itself stays the same as long as no population file it is read
# from changed: a mission packages/game-data/src/aot-routes.ts names, or a
# shared robot_*.pop that missions #base. When one did, this stops and changes
# nothing: run tools/aot-robot-roster.ts, which needs TF2's files. If its
# robots are the same for both commits, add "<old commit> <new commit>" to
# tools/aot-roster-checked.txt, and this reads on from the new one. Used by
# .github/workflows/aot-release.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

commit=${1:-}
[[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "usage: move-aot-pin.sh <full AOT commit>" >&2; exit 2; }
lock=tools/aot.lock.json
roster=packages/game-data/src/aot-robots.generated.ts
routes=packages/game-data/src/aot-routes.ts

read_from=$(sed -n 's/^export const AOT_ROSTER_COMMIT = "\([0-9a-f]\{40\}\)";.*/\1/p' "$roster")
[ -n "$read_from" ] || { echo "::error::$roster has no AOT_ROSTER_COMMIT"; exit 1; }
checked=$(awk -v from="$read_from" '{ sub(/\r$/, "") } $1 == from && $2 ~ /^[0-9a-f]+$/ && length($2) == 40 { to = $2 } END { print to }' tools/aot-roster-checked.txt)
read_from=${checked:-$read_from}
if [ "$read_from" != "$commit" ]; then
	# The API lists at most 300 files, so 300 counts as changed.
	compared=$(gh api "repos/AttackOnTeufort/AOT/compare/$read_from...$commit" --jq '
		"\(.status) \(.files | length)",
		(.files[] | .filename, .previous_filename // empty | select(startswith("scripts/population/")))')
	read -r status files <<< "$compared"
	robots=
	while read -r file; do
		mission=$(basename "$file" .pop)
		if [[ $mission == robot_* ]] || grep -qF "\"$mission\"" "$routes"; then
			robots="$robots $mission"
		fi
	done < <(tail -n +2 <<< "$compared" | sort -u)
	if [ "${status:-}" != ahead ] || [ -n "$robots" ] || [ "${files:-300}" -ge 300 ]; then
		echo "::error::AOT's robots may have changed since ${read_from:0:8} (${status:-no answer}, ${files:-?} files, changed files the roster reads:${robots:- none}): run tools/aot-robot-roster.ts for ${commit:0:8}"
		exit 1
	fi
fi

sed -i -E "s/(\"commit\": *\")[0-9a-f]{40}/\1$commit/" "$lock"
sed -i -E "s/^(export const AOT_ROSTER_COMMIT = \")[0-9a-f]{40}/\1$commit/" "$roster"
grep -q "\"commit\": *\"$commit\"" "$lock" && grep -q "^export const AOT_ROSTER_COMMIT = \"$commit\";" "$roster"
