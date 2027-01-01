import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tool = join(import.meta.dir, "check-file-lines.ts");
const lines = (count: number) => "line\n".repeat(count);
let repo = "";

function git(...args: string[]): string {
	const { status, stderr, stdout } = spawnSync(
		"git",
		["-c", "user.name=test", "-c", "user.email=test@example.com", ...args],
		{ cwd: repo, encoding: "utf8" }
	);
	if (status !== 0) {
		throw new Error(stderr);
	}
	return stdout.trim();
}

function commit(files: Record<string, string>): string {
	for (const [path, text] of Object.entries(files)) {
		writeFileSync(join(repo, path), text);
	}
	git("add", "-A");
	git("commit", "-q", "--no-verify", "-m", "test");
	return git("rev-parse", "HEAD");
}

const check = (...args: string[]) =>
	spawnSync(process.execPath, [tool, "--commit", ...args], {
		cwd: repo,
		encoding: "utf8",
	});

beforeAll(() => {
	repo = mkdtempSync(join(tmpdir(), "file-lines-"));
	git("init", "-q");
});

afterAll(() => {
	rmSync(repo, { force: true, recursive: true });
});

test("--commit names the long files a push would add, and only those", () => {
	const first = commit({ "old.txt": lines(600), "small.txt": lines(10) });
	const good = commit({ "bun.lock": lines(900), "small.txt": lines(499) });
	expect(check(first, good).status).toBe(0);

	const bad = commit({ "small.txt": lines(500) });
	// The working tree says nothing: what counts is the commit.
	writeFileSync(join(repo, "small.txt"), lines(1));
	const refused = check(first, bad);
	expect(refused.status).toBe(1);
	expect(refused.stderr).toContain("Push refused: 1 file(s)");
	expect(refused.stderr).toContain("500  small.txt");
	expect(refused.stderr).not.toContain("old.txt");
});

test("--commit without both commits is an error", () => {
	expect(check("HEAD").status).toBe(2);
});
