// Which commit a build of the site was made from, and the version name the
// site shows for it (the "Version · Build" line in the system menu and
// /version.json). Renown has no release numbers: a build's version is the
// day of its commit in UTC, "2026.12.13", and its build is the commit.
//
// The commit comes from apps/web/build-stamp.txt. `git archive`, which the
// deploy builds from, writes the commit and its time into that file
// (export-subst in .gitattributes); in a git checkout it keeps its
// placeholder, so a local build has no commit and links nowhere.

/** Where a commit of the Renown repo is shown. */
export const COMMIT_URL = "https://github.com/renowntf/renown/commit/";

const COMMIT = /^[0-9a-f]{40}$/;
const STAMP = /^([0-9a-f]{40}) (\d{9,11})$/;

/** A full git commit id, lower case. */
export function isCommit(value: unknown): value is string {
	return typeof value === "string" && COMMIT.test(value);
}

/** The commit and its time from build-stamp.txt, or null when `git archive`
 * did not fill it in. */
export function readBuildStamp(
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

/** The version name for a day: its date in UTC, "2026.12.13". */
export function dayVersion(date: Date): string {
	const pad = (part: number) => String(part).padStart(2, "0");
	return `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(
		date.getUTCDate()
	)}`;
}

/** The commit's page on GitHub; null without a commit. */
export function commitUrl(commit: string | null): string | null {
	return commit ? `${COMMIT_URL}${commit}` : null;
}

/** The first seven characters, the way GitHub shows a commit. */
export function shortBuild(build: string): string {
	return build.slice(0, 7);
}
