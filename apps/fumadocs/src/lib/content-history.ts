import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 10_000;
const PAGES_DIR = "content/docs";
const PAGE_FILE = /\.mdx?$/;
const OBJECT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const WHITESPACE = /\s+/;
const MILLISECONDS = /\.\d{3}Z$/;

/**
 * Committed page dates, keyed by the page path relative to apps/fumadocs
 * (`content/docs/...mdx`). The Docker build copies the tree without .git (see
 * .dockerignore), so it reads the dates from this file instead of the history.
 * Written by `bun run timestamps` and by the pre-commit hook.
 */
export const MANIFEST_FILE = "content-timestamps.json";

/**
 * One moment in the manifest's one format, `2026-12-15T16:06:01Z`, or "" for
 * text that is no date. Git prints UTC as `Z` or as `+00:00` depending on its
 * version, and other zones with their offset; written as they come, every
 * commit would rewrite every page's line.
 */
export function manifestDate(text: string) {
	const time = Date.parse(text);
	return Number.isNaN(time)
		? ""
		: new Date(time).toISOString().replace(MILLISECONDS, "Z");
}

/**
 * The last commit date (author date, as `manifestDate` writes it) of one file
 * in the history of `rev`, or "" when Git has none.
 */
export async function gitDate(cwd: string, relativePath: string, rev = "HEAD") {
	const { stdout } = await execFileAsync(
		"git",
		["log", "-1", "--format=%aI", rev, "--", relativePath],
		{ cwd, encoding: "utf8", timeout: GIT_TIMEOUT_MS }
	);
	return manifestDate(stdout.trim());
}

/** A git command's output split on NUL (the commands here run with -z). */
const gitFields = (cwd: string, args: string[]) =>
	execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		timeout: GIT_TIMEOUT_MS,
	}).split("\0");

/** Page blob ids by path, from `git ls-files -s -z` or `git ls-tree -r -z`. */
function pageBlobs(cwd: string, args: string[]) {
	const blobs = new Map<string, string>();
	for (const entry of gitFields(cwd, [...args, "--", PAGES_DIR])) {
		const tab = entry.indexOf("\t");
		const file = entry.slice(tab + 1);
		const id = entry
			.slice(0, tab)
			.split(" ")
			.find((field) => OBJECT_ID.test(field));
		if (tab > 0 && id && PAGE_FILE.test(file)) {
			blobs.set(file, id);
		}
	}
	return blobs;
}

/** The commits a merge in progress adds as parents (MERGE_HEAD), or none. */
function mergeHeads(cwd: string) {
	const args = ["rev-parse", "--git-path", "MERGE_HEAD"];
	const file = path.resolve(cwd, gitFields(cwd, args).join("").trim());
	return existsSync(file)
		? readFileSync(file, "utf8").split(WHITESPACE).filter(Boolean)
		: [];
}

/** `git diff` arguments: the pages staged for the commit being made. */
const STAGED_PAGES = [
	"diff",
	"--cached",
	"--name-only",
	"--relative",
	"-z",
	"--",
	PAGES_DIR,
];

/**
 * Every tracked page's date, keyed as in the manifest, as `git log` reports
 * it. With `staged` (the pre-commit hook), dates for the commit being made: a
 * staged page is dated now, unless a merge stages it exactly as a merged
 * commit has it. Git's history of that page then follows that side, so the
 * page keeps that side's date.
 */
export async function collectPageDates(cwd: string, staged = false) {
	const tracked = pageBlobs(cwd, ["ls-files", "-s", "-z"]);
	const changed = new Set(staged ? gitFields(cwd, STAGED_PAGES) : []);
	const merged = (staged ? mergeHeads(cwd) : []).map((rev) => ({
		blobs: pageBlobs(cwd, ["ls-tree", "-r", "-z", rev]),
		rev,
	}));
	const now = manifestDate(new Date().toISOString());
	const dateOf = (file: string) => {
		if (!changed.has(file)) {
			return gitDate(cwd, file);
		}
		const blob = tracked.get(file);
		const side = merged.find(({ blobs }) => blobs.get(file) === blob);
		return side ? gitDate(cwd, file, side.rev) : now;
	};
	const files = [...tracked.keys()].sort();
	const found = await Promise.all(files.map(dateOf));
	const dates: Record<string, string> = {};
	for (const [index, file] of files.entries()) {
		const date = found[index];
		if (date) {
			dates[file] = date;
		}
	}
	return dates;
}

/**
 * True only in a clone with its full history. A shallow clone dates every file
 * at its one commit, and a copy without Git (or without the git binary) has no
 * dates at all, so neither may be read as page dates.
 */
export async function hasFullHistory(cwd: string) {
	try {
		const { stdout } = await execFileAsync(
			"git",
			["rev-parse", "--is-shallow-repository"],
			{ cwd, encoding: "utf8", timeout: GIT_TIMEOUT_MS }
		);
		return stdout.trim() === "false";
	} catch {
		return false;
	}
}

/** The manifest's dates, or an empty map when the file is missing. */
export function readManifest(appDir: string): Record<string, string> {
	const file = path.join(appDir, MANIFEST_FILE);
	if (!existsSync(file)) {
		return {};
	}
	return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

/** Manifest keys use forward slashes on every OS. */
export function manifestKey(appDir: string, filePath: string) {
	return path
		.relative(appDir, path.resolve(appDir, filePath))
		.split(path.sep)
		.join("/");
}

/**
 * A hook writes a staged page's date seconds before Git records the commit, so
 * a manifest date counts as current within this margin of the Git date.
 */
export const DATE_TOLERANCE_MS = 60 * 60 * 1000;

/** Pages whose manifest date is missing, extra or off from the Git date. */
export function staleEntries(
	expected: Record<string, string>,
	actual: Record<string, string>,
	toleranceMs = DATE_TOLERANCE_MS
) {
	const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
	return [...keys].sort().filter((key) => {
		const want = expected[key];
		const have = actual[key];
		if (want === undefined || have === undefined) {
			return true;
		}
		const gap = Math.abs(Date.parse(want) - Date.parse(have));
		return Number.isNaN(gap) || gap > toleranceMs;
	});
}

/**
 * The dates to write: a page whose manifest date is still current keeps its
 * line. The hook's date is seconds older than the commit's own, so without
 * this the next commit would touch the line again.
 */
export function settleDates(
	found: Record<string, string>,
	manifest: Record<string, string>
) {
	const stale = new Set(staleEntries(found, manifest));
	return Object.fromEntries(
		Object.entries(found).map(([page, date]) => [
			page,
			stale.has(page) ? date : manifestDate(manifest[page] ?? date),
		])
	);
}

/**
 * The date lookup for the page dates: Git where the full history is there, the
 * committed manifest everywhere else. Nothing runs until the first lookup, so
 * importing this module has no side effects.
 */
export function createDateLookup(appDir: string) {
	let fullHistory: Promise<boolean> | undefined;
	let manifest: Record<string, string> | undefined;
	return async (filePath: string) => {
		const key = manifestKey(appDir, filePath);
		fullHistory ??= hasFullHistory(appDir);
		if (await fullHistory) {
			return gitDate(appDir, key);
		}
		manifest ??= readManifest(appDir);
		return manifest[key] ?? "";
	};
}
