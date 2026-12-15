/// <reference types="bun" />
import { afterAll, describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
	collectPageDates,
	createDateLookup,
	gitDate,
	hasFullHistory,
	MANIFEST_FILE,
	manifestDate,
	manifestKey,
	settleDates,
	staleEntries,
} from "../src/lib/content-history";
import { createContentTimestampReader } from "../src/lib/content-timestamps";

const copyDir = mkdtempSync(path.join(tmpdir(), "docs-copy-"));
afterAll(() => rmSync(copyDir, { force: true, recursive: true }));

describe("staleEntries", () => {
	const git = { "content/docs/a.mdx": "2026-12-01T10:00:00+08:00" };

	it("accepts a manifest date within the hook's margin", () => {
		expect(
			staleEntries(git, { "content/docs/a.mdx": "2026-12-01T02:00:40.000Z" })
		).toEqual([]);
	});

	it("flags an old date, a missing page and a deleted page", () => {
		expect(
			staleEntries(
				{ ...git, "content/docs/new.mdx": "2026-12-02T00:00:00Z" },
				{
					"content/docs/a.mdx": "2026-11-01T00:00:00Z",
					"content/docs/gone.mdx": "2026-10-01T00:00:00Z",
				}
			)
		).toEqual([
			"content/docs/a.mdx",
			"content/docs/gone.mdx",
			"content/docs/new.mdx",
		]);
	});

	it("flags a date that does not parse", () => {
		expect(staleEntries(git, { "content/docs/a.mdx": "soon" })).toEqual([
			"content/docs/a.mdx",
		]);
	});
});

describe("manifestDate", () => {
	it("writes one moment one way, however Git or the clock prints it", () => {
		for (const text of [
			"2026-12-15T16:06:01Z",
			"2026-12-15T16:06:01+00:00",
			"2026-12-16T00:06:01+08:00",
			"2026-12-15T16:06:01.842Z",
		]) {
			expect(manifestDate(text)).toBe("2026-12-15T16:06:01Z");
		}
	});

	it("is empty for a page Git has no date for", () => {
		expect(manifestDate("")).toBe("");
	});
});

describe("settleDates", () => {
	it("leaves a current page's line alone and writes the rest", () => {
		expect(
			settleDates(
				{
					"content/docs/a.mdx": "2026-12-01T02:00:07Z",
					"content/docs/b.mdx": "2026-12-05T00:00:00Z",
					"content/docs/new.mdx": "2026-12-06T00:00:00Z",
				},
				{
					"content/docs/a.mdx": "2026-12-01T02:00:00Z",
					"content/docs/b.mdx": "2026-11-01T00:00:00Z",
					"content/docs/gone.mdx": "2026-10-01T00:00:00Z",
				}
			)
		).toEqual({
			"content/docs/a.mdx": "2026-12-01T02:00:00Z",
			"content/docs/b.mdx": "2026-12-05T00:00:00Z",
			"content/docs/new.mdx": "2026-12-06T00:00:00Z",
		});
	});
});

describe("a copy without Git history (the Docker build)", () => {
	mkdirSync(path.join(copyDir, "content", "docs"), { recursive: true });
	const page = path.join(copyDir, "content", "docs", "intro.mdx");
	writeFileSync(page, "# Intro\n");

	it("is not read as a full history", async () => {
		expect(await hasFullHistory(copyDir)).toBe(false);
	});

	it("keys pages with forward slashes, from absolute and relative paths", () => {
		expect(manifestKey(copyDir, page)).toBe("content/docs/intro.mdx");
		expect(manifestKey(copyDir, "content/docs/intro.mdx")).toBe(
			"content/docs/intro.mdx"
		);
	});

	it("dates a page from the manifest, and a page missing from it with nothing", async () => {
		writeFileSync(
			path.join(copyDir, MANIFEST_FILE),
			JSON.stringify({ "content/docs/intro.mdx": "2026-12-03T09:00:00Z" })
		);
		const read = createContentTimestampReader(createDateLookup(copyDir));
		expect((await read(page))?.toISOString()).toBe("2026-12-03T09:00:00.000Z");
		expect(await read(path.join(copyDir, "content", "docs", "x.mdx"))).toBe(
			null
		);
	});
});

describe("the pre-commit hook in a merge", () => {
	const repo = mkdtempSync(path.join(tmpdir(), "docs-merge-"));
	afterAll(() => rmSync(repo, { force: true, recursive: true }));
	const config = path.join(repo, "gitconfig");
	writeFileSync(
		config,
		"[user]\n\tname = Docs Test\n\temail = docs@example.invalid\n"
	);
	const git = (args: string[], date?: string) =>
		execFileSync("git", args, {
			cwd: repo,
			encoding: "utf8",
			env: {
				...process.env,
				GIT_CONFIG_GLOBAL: config,
				GIT_CONFIG_NOSYSTEM: "1",
				...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}),
			},
		});
	const write = (page: string, text: string) =>
		writeFileSync(path.join(repo, "content", "docs", page), text);

	it("dates what the merge brings in as its side does, and only its own edits now", async () => {
		mkdirSync(path.join(repo, "content", "docs"), { recursive: true });
		git(["init", "-q"]);
		write("a.mdx", "a\n");
		write("b.mdx", "b\n");
		git(["add", "content"]);
		git(["commit", "-qm", "base"], "2026-11-01T00:00:00Z");
		git(["checkout", "-qb", "side"]);
		write("b.mdx", "b on the side\n");
		git(["commit", "-qam", "side"], "2026-11-02T00:00:00Z");
		git(["checkout", "-q", "-"]);
		write("a.mdx", "a on the main line\n");
		git(["commit", "-qam", "main"], "2026-11-03T00:00:00Z");
		git(["merge", "-q", "--no-ff", "--no-commit", "side"]);
		write("c.mdx", "added by the merge\n");
		git(["add", "content"]);

		const hook = await collectPageDates(repo, true);
		const parsed = Object.fromEntries(
			Object.entries(hook).map(([page, date]) => [page, Date.parse(date)])
		);
		expect(parsed).toMatchObject({
			"content/docs/a.mdx": Date.parse("2026-11-03T00:00:00Z"),
			"content/docs/b.mdx": Date.parse("2026-11-02T00:00:00Z"),
		});
		expect(hook["content/docs/b.mdx"]).toBe("2026-11-02T00:00:00Z");
		git(["commit", "-qm", "merge side"]);
		expect(staleEntries(await collectPageDates(repo), hook)).toEqual([]);
	});

	it("dates a commit made in another time zone in UTC", async () => {
		write("zone.mdx", "from Singapore\n");
		git(["add", "content"]);
		git(["commit", "-qm", "zone"], "2026-12-16T00:06:01+08:00");
		expect(await gitDate(repo, "content/docs/zone.mdx")).toBe(
			"2026-12-15T16:06:01Z"
		);
	});
});

describe("this checkout", () => {
	const appDir = path.dirname(import.meta.dir);

	it("dates a committed page from Git, or from the manifest without history", async () => {
		const read = createContentTimestampReader(createDateLookup(appDir));
		const date = await read(path.join(appDir, "content", "docs", "index.mdx"));
		expect(date).toBeInstanceOf(Date);
	});
});
