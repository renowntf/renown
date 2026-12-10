// Where Renown gets Attack on Teufort. AOT is its own project
// (github.com/AttackOnTeufort/AOT) that any server can host without Renown.
// Renown runs it unchanged and talks to it only through include/aot.inc, so
// no AOT file lives in this repo: tools/aot.lock.json pins the AOT commit
// Renown builds, tests and deploys, and this file checks that commit out
// into .vendor-cache/aot.
//
//   bun tools/aot-source.ts      prints the AOT folder, fetching it first
//
// AOT_DIR=<path> uses a local AOT checkout instead, to work on AOT and try it
// under Renown before the change lands in AOT and the pin moves.

import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export const repoRoot = resolve(import.meta.dir, "..");
const lockPath = join(repoRoot, "tools/aot.lock.json");
const cachePath = join(repoRoot, ".vendor-cache/aot");
const marker = "addons/sourcemod/scripting/aot.sp";
const FULL_COMMIT = /^[0-9a-f]{40}$/;

/** The AOT repo and the commit Renown uses. */
export interface AotLock {
	commit: string;
	repo: string;
}

export async function aotLock(): Promise<AotLock> {
	const lock = JSON.parse(await readFile(lockPath, "utf8")) as Partial<AotLock>;
	if (typeof lock.repo !== "string" || !FULL_COMMIT.test(lock.commit ?? "")) {
		throw new Error(
			`${lockPath} needs "repo" and a full 40-character "commit"`
		);
	}
	return lock as AotLock;
}

function git(args: string[], cwd: string): string {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	if (result.status !== 0) {
		throw new Error(
			`git ${args.join(" ")} failed:\n${result.stderr || result.stdout}`
		);
	}
	return result.stdout.trim();
}

function hasCommit(commit: string): boolean {
	return (
		spawnSync("git", ["cat-file", "-e", `${commit}^{commit}`], {
			cwd: cachePath,
		}).status === 0
	);
}

/** True when .vendor-cache/aot is the top of its own git repository. */
function isOwnRepository(): boolean {
	const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
		cwd: cachePath,
		encoding: "utf8",
	});
	if (result.status !== 0) {
		return false;
	}
	const same = (path: string): string => {
		const real = realpathSync(resolve(path));
		return process.platform === "win32" ? real.toLowerCase() : real;
	};
	return same(result.stdout.trim()) === same(cachePath);
}

let cached: Promise<string> | undefined;

/** The AOT checkout: AOT_DIR when set, else the pinned commit in .vendor-cache/aot. */
export function aotRoot(): Promise<string> {
	cached ??= resolveRoot();
	return cached;
}

async function resolveRoot(): Promise<string> {
	const local = process.env.AOT_DIR;
	if (local) {
		const path = resolve(local);
		if (!existsSync(join(path, marker))) {
			throw new Error(`AOT_DIR=${local} is not an AOT checkout (no ${marker})`);
		}
		return path;
	}
	const { repo, commit } = await aotLock();
	// A clone that was killed part way leaves a .git that is not a repository.
	// Git then searches the parent folders, so every git call below would act
	// on whatever repository holds this one. Start that cache again.
	if (existsSync(join(cachePath, ".git")) && !isOwnRepository()) {
		rmSync(cachePath, { force: true, recursive: true });
	}
	if (!existsSync(join(cachePath, ".git"))) {
		git(["clone", "--quiet", "--no-checkout", repo, cachePath], repoRoot);
	}
	const head = spawnSync("git", ["rev-parse", "HEAD"], {
		cwd: cachePath,
		encoding: "utf8",
	}).stdout.trim();
	// A changed tracked file in the cache is put back: the cache is not a place
	// to edit AOT (AOT_DIR is).
	const changed = (): boolean => {
		const status = spawnSync(
			"git",
			["status", "--porcelain", "--untracked-files=no"],
			{ cwd: cachePath, encoding: "utf8" }
		);
		return status.status !== 0 || status.stdout.trim() !== "";
	};
	if (head !== commit || changed()) {
		if (!hasCommit(commit)) {
			git(["fetch", "--quiet", "origin"], cachePath);
		}
		if (!hasCommit(commit)) {
			git(["fetch", "--quiet", "origin", commit], cachePath);
		}
		git(["checkout", "--quiet", "--force", "--detach", commit], cachePath);
	}
	return cachePath;
}

if (import.meta.main) {
	console.log(await aotRoot());
}
