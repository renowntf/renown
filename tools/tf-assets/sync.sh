#!/bin/sh
# Copies the store objects a remote store lacks, over ssh, so a build machine
# can run fetch.sh for the manifest in this checkout.
#
#   sh tools/tf-assets/sync.sh <local-store> <ssh-target> [remote-store] [prefix]
#
# remote-store defaults to /srv/renown-tf-assets. With a prefix (such as game/),
# only the objects of the files under it are sent. Extra ssh options can go in
# $SSH, e.g. SSH="ssh -p 2222".
set -eu

here=$(cd "$(dirname "$0")" && pwd)
local=${1:?usage: sync.sh <local-store> <ssh-target> [remote-store]}
target=${2:?usage: sync.sh <local-store> <ssh-target> [remote-store]}
remote=${3:-/srv/renown-tf-assets}
prefix=${4:-}
ssh=${SSH:-ssh}

have=$($ssh "$target" "mkdir -p '$remote/objects' && ls '$remote/objects'")
need=$(printf '%s\n' "$have" | awk -v p="$prefix" '
	NR == FNR { have[$0] = 1; next }
	p != "" && index(substr($0, 67), p) != 1 { next }
	{ s = substr($0, 1, 64) }
	!(s in have) && !seen[s]++ { print s }
' - "$here/manifest.txt")
if [ -z "$need" ]; then
	echo "sync: $target:$remote already has every object"
	exit 0
fi
count=$(echo "$need" | grep -c .)
echo "sync: sending $count objects to $target:$remote"
# Only this user's own files: an older object can belong to root.
(cd "$local/objects" && echo "$need" | tar -cf - -T -) |
	$ssh "$target" "tar -xf - -C '$remote/objects' && find '$remote/objects' -type f -user \"\$(id -un)\" ! -perm 444 -exec chmod 444 {} +"
echo "sync: done"
