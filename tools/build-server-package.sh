#!/usr/bin/env bash
# Builds the Linux server package from a clean checkout, the same steps as the
# sourcemod job in .github/workflows/ci.yml: the SourceMod 1.12 compiler, REST
# in Pawn 1.3.2 built with tools/patches/ripext-frame-hook-lock.patch, the
# plugin compile, the runtime fetch, both runtime checks, then
# tools/package-sourcemod.ps1.
#
#   bash tools/build-server-package.sh [--setup] [out.tgz]
#
# Needs bun, git, curl, perl, python3 with venv, g++-multilib and pwsh.
# --setup installs all but bun with apt and unpacks PowerShell; it is for a
# throwaway Debian or Ubuntu container that runs as root.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
work="$root/.vendor-cache/server-package"
mkdir -p "$work"

setup=0
out=""
for arg in "$@"; do
	case "$arg" in
		--setup) setup=1 ;;
		*) out=$arg ;;
	esac
done

pwsh_version=7.4.22
pwsh_sha256=9de443bef974f219c98a33b0f4096aace7f30b42188f37a1b14c5da7e82c8a6a

if [ "$setup" = 1 ]; then
	export DEBIAN_FRONTEND=noninteractive
	dpkg --add-architecture i386
	apt-get update -qq
	apt-get install -y -qq --no-install-recommends \
		ca-certificates curl git perl python3 python3-venv \
		g++-multilib libstdc++6 lib32stdc++6 libicu-dev
	if ! command -v pwsh >/dev/null 2>&1; then
		archive="$work/powershell-$pwsh_version-linux-x64.tar.gz"
		curl --fail --location --retry 3 --silent --show-error -o "$archive" \
			"https://github.com/PowerShell/PowerShell/releases/download/v$pwsh_version/powershell-$pwsh_version-linux-x64.tar.gz"
		echo "$pwsh_sha256  $archive" | sha256sum --check --quiet
		mkdir -p "$work/pwsh"
		tar -xzf "$archive" -C "$work/pwsh"
		chmod +x "$work/pwsh/pwsh"
		ln -sf "$work/pwsh/pwsh" /usr/local/bin/pwsh
	fi
fi

for tool in bun git curl perl python3 g++ pwsh; do
	command -v "$tool" >/dev/null 2>&1 || {
		echo "build-server-package: $tool is missing (run with --setup in a container)" >&2
		exit 1
	}
done

# SourceMod 1.12 compiler.
if [ ! -x tools/.sourcemod/addons/sourcemod/scripting/spcomp ]; then
	mkdir -p tools/.sourcemod
	curl --fail --location --retry 3 --silent --show-error \
		https://github.com/alliedmodders/sourcemod/releases/download/1.12.0.7251/sourcemod-1.12.0-git7251-linux.tar.gz |
		tar -xz -C tools/.sourcemod
	chmod +x tools/.sourcemod/addons/sourcemod/scripting/spcomp
fi

# REST in Pawn with the game-frame queue-lock patch, for 32-bit and 64-bit.
ripext="$work/ripext"
ripext_package="$ripext/build/package/addons/sourcemod"
if [ ! -f "$ripext_package/extensions/x64/rip.ext.so" ]; then
	rm -rf "$ripext" "$work/sourcemod-source" "$work/venv"
	python3 -m venv "$work/venv"
	"$work/venv/bin/pip" install --quiet --upgrade pip setuptools wheel
	"$work/venv/bin/pip" install --quiet git+https://github.com/alliedmodders/ambuild
	git clone --quiet --depth 1 --branch 1.3.2 https://github.com/ErikMinekus/sm-ripext.git "$ripext"
	git clone --quiet --depth 1 --branch 1.12-dev --recurse-submodules --shallow-submodules \
		https://github.com/alliedmodders/sourcemod.git "$work/sourcemod-source"
	git -C "$ripext" apply "$root/tools/patches/ripext-frame-hook-lock.patch"
	# gcc 14 (Debian trixie) flags a false stringop-overflow in the bundled
	# jansson (src/load.c), and REST in Pawn builds with -Werror. gcc 13 on the
	# GitHub runner does not warn. Keep the warning, drop the error.
	sed -i "s/^\([[:space:]]*\)'-Werror',$/&\n\1'-Wno-error=stringop-overflow',/" "$ripext/AMBuildScript"
	grep -q "'-Wno-error=stringop-overflow'," "$ripext/AMBuildScript" || {
		echo "build-server-package: could not add -Wno-error=stringop-overflow to REST in Pawn's AMBuildScript" >&2
		exit 1
	}
	mkdir -p "$ripext/build"
	(
		cd "$ripext/build"
		perl ../curl/lib/mk-ca-bundle.pl
		export CC=gcc CXX=g++ PATH="$work/venv/bin:$PATH"
		python ../configure.py --enable-optimize --targets=x86,x86_64 --sm-path="$work/sourcemod-source"
		ambuild
	)
fi

overlay_ripext() {
	local sourcemod="$root/game/tf/addons/sourcemod"
	mkdir -p "$sourcemod/extensions/x64" "$sourcemod/configs/ripext"
	cp "$ripext_package/extensions/rip.ext.so" "$sourcemod/extensions/rip.ext.so"
	cp "$ripext_package/extensions/x64/rip.ext.so" "$sourcemod/extensions/x64/rip.ext.so"
	cp "$ripext_package/configs/ripext/ca-bundle.crt" "$sourcemod/configs/ripext/ca-bundle.crt"
}

bun tools/generate-mvm-contract-seed.ts
pwsh -NoProfile -File tools/compile-sourcemod.ps1 -SkipOptionalAi
pwsh -NoProfile -File tools/fetch-sourcemod-runtime.ps1
# The fetch writes the stock REST in Pawn release, so the patched build goes
# on top of it.
overlay_ripext
pwsh -NoProfile -File tools/verify-ripext-runtime.ps1
pwsh -NoProfile -File tools/verify-accelerator-runtime.ps1

if [ -n "$out" ]; then
	pwsh -NoProfile -File tools/package-sourcemod.ps1 -SkipBuild -RequirePatchedRipext -OutFile "$out"
else
	pwsh -NoProfile -File tools/package-sourcemod.ps1 -SkipBuild -RequirePatchedRipext
fi
