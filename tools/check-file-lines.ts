// Pre-commit guard: every staged text file must stay under MAX_LINES lines.
//
//   bun tools/check-file-lines.ts          checks the staged version of each
//                                          added, copied, modified or renamed file
//   bun tools/check-file-lines.ts --all    lists every tracked or new file over
//                                          the limit (for the split sweep)
//   bun tools/check-file-lines.ts --paths <file...>
//                                          checks only these files (working tree)
//   bun tools/check-file-lines.ts --commit <base> <commit>
//                                          checks what <commit> changed since
//                                          <base>, as it is in <commit>: for a
//                                          push of commits no hook has seen
//
// Lockfiles, vendored code and generated game data are skipped (SKIP below):
// nobody edits them by hand, so splitting them would only break their tools.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const MAX_LINES = 500;

const SKIP: RegExp[] = [
	// Lockfiles.
	/(^|\/)bun\.lockb?$/,
	/(^|\/)package-lock\.json$/,
	/(^|\/)yarn\.lock$/,
	/(^|\/)pnpm-lock\.yaml$/,
	/\.lock$/,
	// Vendored SourceMod includes and third-party plugin sources.
	/^game\/tf\/addons\/sourcemod\/scripting\/include\//,
	/^game\/tf\/addons\/sourcemod\/scripting\/third_party\//,
	// Generated or game data: mission files, gamedata, translations, maps.
	/^game\/tf\/scripts\/population\//,
	/^game\/tf\/addons\/sourcemod\/gamedata\//,
	/^game\/tf\/addons\/sourcemod\/translations\//,
	/^game\/tf\/maps\//,
	/\.(pop|nav|bsp|vpk|smx|vtf|vmt|mdl|vvd|phy|vtx)$/,
	// Generated sources and seeds, remade by their tools/generate-* scripts.
	/\.generated\.[cm]?[jt]sx?$/,
	// The Renown API's OpenAPI document and answer schemas (tools/generate-openapi.ts).
	/\.generated\.json$/,
	// Generated plugin data, remade by its tool (wave_pars.generated.inc).
	/\.generated\.inc$/,
	/\.seed\.cfg$/,
	// The TF2 file list, written by tools/tf-assets/pack.sh.
	/^tools\/tf-assets\/manifest\.txt$/,
	// Licence texts, copied verbatim.
	/(^|\/)LICENSE$/,
	// Icon jobs for tools/weapon-icons.py, written by tools/weapon-roster.ts
	// (writeRoster in tools/weapon-roster/output.ts).
	/^tools\/weapon-icons\.json$/,
	// Generated build output and snapshots.
	/^packages\/gamecloud\/lib\//,
	/(^|\/)(dist|build|target|\.next|\.turbo|node_modules|coverage)\//,
	/(^|\/)\.next-[^/]+\//,
	/^tools\/[^/]+\/out\//,
	/\.snap$/,
	/\.min\.(js|css)$/,
	/\.map$/,
];

function git(args: string[]): Buffer {
	const result = spawnSync("git", args, { maxBuffer: 1024 * 1024 * 512 });
	if (result.status !== 0) {
		throw new Error(
			`git ${args.join(" ")} failed: ${result.stderr.toString()}`
		);
	}
	return result.stdout;
}

function splitNul(output: Buffer): string[] {
	return output
		.toString("utf8")
		.split("\0")
		.filter((entry) => entry.length > 0);
}

function isSkipped(path: string): boolean {
	const normalized = path.replaceAll("\\", "/");
	return SKIP.some((pattern) => pattern.test(normalized));
}

// Lines as an editor shows them: a last line without a newline still counts.
function countLines(content: Buffer): number | null {
	if (content.includes(0)) {
		return null; // binary
	}
	if (content.length === 0) {
		return 0;
	}
	let lines = 0;
	for (const byte of content) {
		if (byte === 10) {
			lines++;
		}
	}
	return content.at(-1) === 10 ? lines : lines + 1;
}

function stagedFiles(): string[] {
	return splitNul(
		git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])
	);
}

function allFiles(): string[] {
	const tracked = splitNul(git(["ls-files", "-z"]));
	const untracked = splitNul(
		git(["ls-files", "--others", "--exclude-standard", "-z"])
	);
	return [...new Set([...tracked, ...untracked])];
}

function readStaged(path: string): Buffer {
	return git(["show", `:${path}`]);
}

function changedFiles(base: string, commit: string): string[] {
	return splitNul(
		git(["diff", "--name-only", "--diff-filter=ACMR", "-z", base, commit])
	);
}

function readWorking(path: string): Buffer | null {
	try {
		return readFileSync(path);
	} catch {
		return null; // deleted in the working tree
	}
}

const all = process.argv.includes("--all");
// --paths <file...>: only these files, as they are in the working tree (CI
// checks one area this way).
const pathsAt = process.argv.indexOf("--paths");
const given = pathsAt === -1 ? null : process.argv.slice(pathsAt + 1);
const working = all || given !== null;
const commitAt = process.argv.indexOf("--commit");
const [base, commit] =
	commitAt === -1 ? [] : process.argv.slice(commitAt + 1, commitAt + 3);
if (commitAt !== -1 && !(base && commit)) {
	console.error("--commit needs two commits: <base> <commit>");
	process.exit(2);
}

function filesToCheck(): string[] {
	if (given) {
		return given;
	}
	if (base && commit) {
		return changedFiles(base, commit);
	}
	return all ? allFiles() : stagedFiles();
}

function read(path: string): Buffer | null {
	if (working) {
		return readWorking(path);
	}
	return commit ? git(["show", `${commit}:${path}`]) : readStaged(path);
}

const files = filesToCheck().filter((path) => !isSkipped(path));
const over: { path: string; lines: number }[] = [];
for (const path of files) {
	const content = read(path);
	if (content === null) {
		continue;
	}
	const lines = countLines(content);
	if (lines !== null && lines >= MAX_LINES) {
		over.push({ lines, path });
	}
}
over.sort((a, b) => b.lines - a.lines);

if (over.length === 0) {
	if (all) {
		console.log(`Every file is under ${MAX_LINES} lines.`);
	}
	process.exit(0);
}

const heading = working
	? `${over.length} files have ${MAX_LINES} lines or more:`
	: `${commit ? "Push" : "Commit"} refused: ${over.length} file(s) have ${MAX_LINES} lines or more. Split them into smaller modules.`;
console.error(heading);
for (const { path, lines } of over) {
	console.error(`  ${String(lines).padStart(6)}  ${path}`);
}
process.exit(1);
