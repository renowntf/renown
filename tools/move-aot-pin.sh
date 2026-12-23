#!/usr/bin/env bash
# Moves the Attack on Teufort pin to a newer commit of AOT:
#
#   bash tools/move-aot-pin.sh <AOT commit>
#
# Writes tools/aot.lock.json, and the commit the robot roster says it was read
# from (AOT_ROSTER_COMMIT, which aot-robots.test.ts compares with the pin).
# The roster itself stays the same as long as no AOT population file changed.
# When one did, this stops and changes nothing: run tools/aot-robot-roster.ts,
# which needs TF2's files. Used by .github/workflows/aot-release.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

commit=${1:-}
[[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "usage: move-aot-pin.sh <full AOT commit>" >&2; exit 2; }
lock=tools/aot.lock.json
roster=packages/game-data/src/aot-robots.generated.ts

read_from=$(sed -n 's/^export const AOT_ROSTER_COMMIT = "\([0-9a-f]\{40\}\)";.*/\1/p' "$roster")
[ -n "$read_from" ] || { echo "::error::$roster has no AOT_ROSTER_COMMIT"; exit 1; }
if [ "$read_from" != "$commit" ]; then
	# The API lists at most 300 files, so 300 counts as changed.
	read -r status robots files < <(gh api "repos/AttackOnTeufort/AOT/compare/$read_from...$commit" --jq '
		"\(.status) \([.files[] | select([.filename, .previous_filename // ""] | any(startswith("scripts/population/")))] | length) \(.files | length)"')
	if [ "${status:-}" != ahead ] || [ "$robots" != 0 ] || [ "$files" -ge 300 ]; then
		echo "::error::AOT's robots may have changed since ${read_from:0:8} (${status:-no answer}, ${robots:-?} population files, ${files:-?} files): run tools/aot-robot-roster.ts for ${commit:0:8}"
		exit 1
	fi
fi

sed -i -E "s/(\"commit\": *\")[0-9a-f]{40}/\1$commit/" "$lock"
sed -i -E "s/^(export const AOT_ROSTER_COMMIT = \")[0-9a-f]{40}/\1$commit/" "$roster"
grep -q "\"commit\": *\"$commit\"" "$lock" && grep -q "^export const AOT_ROSTER_COMMIT = \"$commit\";" "$roster"
