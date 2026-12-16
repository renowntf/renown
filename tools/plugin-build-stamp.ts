// The build stamp of the Renown plugin: which commit it was compiled from,
// its version (the commit's day in UTC, "2026.12.13"), the day it was built
// and the AOT commit tools/aot.lock.json pins. The plugin's !version and its
// heartbeat report them (scripting/renown/version.inc).
//
//   bun tools/plugin-build-stamp.ts <folder> [aot checkout]
//       writes <folder>/renown_build.inc for spcomp's -i, and
//       <folder>/aot-defines.txt: the spcomp macros AOT_BUILD_COMMIT and
//       AOT_BUILD_DATE for aot.sp (its aot/version.inc), the pinned commit
//       and its day in UTC (the day only when the checkout's git knows it).
//       Prints the folder.
//
// tools/compile-sourcemod.ps1 (the game package, the autoship) and
// tools/plugin-linux.sh (the gates) run it before they compile. The commit
// comes from tools/build-stamp.txt, which `git archive` fills in
// (export-subst in .gitattributes); in a checkout, from git, and only when
// the tracked files match their commit. Otherwise the build has no commit and
// the plugin calls itself a local build: nobody types a commit in.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { aotLock, repoRoot } from "./aot-source";

const COMMIT = /^[0-9a-f]{40}$/;
const STAMP = /^([0-9a-f]{40}) (\d{9,11})$/;

export interface PluginBuildStamp {
	aotCommit: string;
	/** The day the plugin was built, UTC: "2026-12-13". */
	builtDay: string;
	/** Empty for a local build. */
	commit: string;
	/** When the commit was made, in Unix seconds; 0 for a local build. */
	committedAt: number;
	/** The commit's day in UTC, "2026.12.13"; the build's day without one. */
	version: string;
}

/** The commit and its time `git archive` wrote into tools/build-stamp.txt. */
export function readStampText(
	text: string
): { commit: string; committedAt: Date } | null {
	const match = STAMP.exec(text.trim());
	if (!(match?.[1] && match[2])) {
		return null;
	}
	return {
		commit: match[1],
		committedAt: new Date(Number(match[2]) * 1000),
	};
}

function git(args: string[], cwd = repoRoot): string | null {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	return result.status === 0 ? result.stdout.trim() : null;
}

/** HEAD of the repo's own checkout, when its tracked files match it. */
function checkoutCommit(): { commit: string; committedAt: Date } | null {
	const top = git(["rev-parse", "--show-toplevel"]);
	if (!top || resolve(top) !== resolve(repoRoot)) {
		return null;
	}
	const dirty = git(["status", "--porcelain", "--untracked-files=no"]);
	const head = git(["log", "-1", "--format=%H %ct"]);
	return dirty === "" && head ? readStampText(head) : null;
}

function day(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function pluginBuildStamp(
	stampText: string,
	aotCommit: string,
	now: Date,
	checkout: () => { commit: string; committedAt: Date } | null = checkoutCommit
): PluginBuildStamp {
	const source = readStampText(stampText) ?? checkout();
	return {
		aotCommit: COMMIT.test(aotCommit) ? aotCommit : "",
		builtDay: day(now),
		commit: source ? source.commit : "",
		committedAt: source ? source.committedAt.getTime() / 1000 : 0,
		version: day(source ? source.committedAt : now).replaceAll("-", "."),
	};
}

/**
 * The plugin's version as SourceMod sees it (myinfo): the commit's day and
 * its first ten characters, "2026.12.13.dfff0a5221", one per build, because a
 * server installs a released build when its version differs
 * (scripting/renown_updater.sp, tools/updater-pack.ts). Empty for a local
 * build, which keeps RENOWN_VERSION and never updates.
 */
export function pluginVersion(stamp: PluginBuildStamp): string {
	return stamp.commit ? `${stamp.version}.${stamp.commit.slice(0, 10)}` : "";
}

/** renown_build.inc: the stamp as spcomp string macros. */
export function stampInclude(stamp: PluginBuildStamp): string {
	const version = pluginVersion(stamp);
	return [
		"// Written by tools/plugin-build-stamp.ts for one compile; never committed.",
		"#if defined _renown_build_included",
		"    #endinput",
		"#endif",
		"#define _renown_build_included",
		`#define RENOWN_BUILD_COMMIT "${stamp.commit}"`,
		`#define RENOWN_BUILD_TIME ${stamp.committedAt}`,
		`#define RENOWN_BUILD_VERSION "${stamp.version}"`,
		`#define RENOWN_BUILT_DAY "${stamp.builtDay}"`,
		`#define RENOWN_AOT_COMMIT "${stamp.aotCommit}"`,
		...(version ? [`#define RENOWN_PLUGIN_VERSION "${version}"`] : []),
		"",
	].join("\n");
}

/** aot.sp's build macros: the pinned commit and its day, one per line. */
export function aotDefines(
	aotCommit: string,
	committedAt: Date | null
): string {
	const lines = COMMIT.test(aotCommit)
		? [`AOT_BUILD_COMMIT="${aotCommit}"`]
		: [];
	if (committedAt) {
		lines.push(`AOT_BUILD_DATE="${day(committedAt)}"`);
	}
	return lines.map((line) => `${line}\n`).join("");
}

/** When the pinned AOT commit was made, from the AOT checkout's git. */
function aotCommittedAt(
	aotRoot: string | undefined,
	commit: string
): Date | null {
	if (!(aotRoot && COMMIT.test(commit))) {
		return null;
	}
	const time = git(["log", "-1", "--format=%ct", commit], aotRoot);
	return time && /^\d+$/.test(time) ? new Date(Number(time) * 1000) : null;
}

if (import.meta.main) {
	const folder = process.argv[2];
	if (!folder) {
		console.error(
			"usage: bun tools/plugin-build-stamp.ts <folder> [aot checkout]"
		);
		process.exit(64);
	}
	const aotCommit = (await aotLock()).commit;
	const stamp = pluginBuildStamp(
		readFileSync(join(repoRoot, "tools/build-stamp.txt"), "utf8"),
		aotCommit,
		new Date()
	);
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, "renown_build.inc"), stampInclude(stamp));
	writeFileSync(
		join(folder, "aot-defines.txt"),
		aotDefines(aotCommit, aotCommittedAt(process.argv[3], aotCommit))
	);
	console.error(
		`plugin build: ${stamp.commit || "local build"}, version ${stamp.version}, AOT ${stamp.aotCommit.slice(0, 7)}`
	);
	console.log(resolve(folder));
}
