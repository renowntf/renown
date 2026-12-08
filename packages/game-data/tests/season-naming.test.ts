import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import {
	type ScanSyntax,
	SOURCEPAWN,
	seasonNumberHits,
	TYPESCRIPT,
	withoutComments,
} from "./season-naming-scan";

// The naming rule of 8 Dec 2026 (R-23): no season number is written into
// what a player sees outside the update page (/season-0, in apps/web). The
// launch update is LAUNCH_UPDATE's name, and the season's name is read from
// the season config. This scans the game data, the emails, the plugin and
// the mock API the site runs on in development (tools/dev-mock*) for
// "Season <number>" in code and strings (comments and each tree's test files
// aside).
// The web's own list of removed texts is apps/web/src/lib/promise-text.test.ts.

const REPO = join(import.meta.dir, "..", "..", "..");
const PLUGIN = "game/tf/addons/sourcemod/scripting";

/** The plugin's own tests: tests.inc, tests_robots.inc, levels_tests.inc. */
const PLUGIN_TEST = /(^|_)tests(_\w+)?\.inc$/;
const TS_TEST = /\.test\.ts$/;

/** Each tree, its source files, and its test files (fixtures, not scanned). */
const TREES: readonly {
	dir: string;
	source: RegExp;
	syntax: ScanSyntax;
	test: RegExp;
}[] = [
	{
		dir: "packages/game-data/src",
		source: /\.ts$/,
		syntax: TYPESCRIPT,
		test: TS_TEST,
	},
	{
		dir: "packages/emails/src",
		source: /\.ts$/,
		syntax: TYPESCRIPT,
		test: TS_TEST,
	},
	{
		dir: `${PLUGIN}/renown`,
		source: /\.(inc|sp)$/,
		syntax: SOURCEPAWN,
		test: PLUGIN_TEST,
	},
	{ dir: "tools/dev-mock", source: /\.ts$/, syntax: TYPESCRIPT, test: TS_TEST },
];

/** The plugin's main file, next to its tree. */
const PLUGIN_MAIN = `${PLUGIN}/renown.sp`;

/** The mock API's files at the top of tools/, next to the tools/dev-mock tree. */
const DEV_MOCK = /^dev-mock.*\.ts$/;

/**
 * The only season numbers allowed, by file and line: the season config that
 * is the one source of the season's name, Admin's help on how the schedule
 * labels a season (Admin only, never shown to players), and made-up seasons
 * in the email examples (EXAMPLE DATA ONLY) of templates that take the
 * season's name from their caller.
 */
const ALLOWED: readonly { file: string; line: string }[] = [
	{
		file: "packages/game-data/src/season-config.ts",
		line: 'label: "Season 1 · Smissmas",',
	},
	{
		file: "packages/game-data/src/tunables-sections-seasons.ts",
		line: `'Read as "Season 5 · Smissmas 2026".'`,
	},
	{
		file: "packages/emails/src/examples.ts",
		line: 'detail: "Season 12, one month",',
	},
	{ file: "packages/emails/src/examples.ts", line: 'name: "Season 12",' },
	{ file: "packages/emails/src/examples.ts", line: 'seasonName: "Season 11",' },
	{
		file: "packages/emails/src/examples.ts",
		line: 'endedSeason: "Season 11",',
	},
];

function filesIn(dir: string, source: RegExp, testFile: RegExp): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return filesIn(path, source, testFile);
		}
		return source.test(name) && !testFile.test(name) ? [path] : [];
	});
}

function scanned(): { file: string; syntax: ScanSyntax }[] {
	const files = TREES.flatMap(({ dir, source, syntax, test: testFile }) =>
		filesIn(join(REPO, dir), source, testFile).map((path) => ({
			file: relative(REPO, path).replaceAll("\\", "/"),
			syntax,
		}))
	);
	const devMocks = readdirSync(join(REPO, "tools"))
		.filter((name) => DEV_MOCK.test(name))
		.map((name) => ({ file: `tools/${name}`, syntax: TYPESCRIPT }));
	return [...files, { file: PLUGIN_MAIN, syntax: SOURCEPAWN }, ...devMocks];
}

describe("the scan reads only what a player can be shown", () => {
	test("strings count, comments do not", () => {
		const source = [
			"// Season 0 was the preseason.",
			"/* Season 1 · Smissmas */",
			'const a = "Season 2 pass";',
			// biome-ignore lint/suspicious/noTemplateCurlyInString: source text under test
			"const b = `${x} SEASON 3`;",
		].join("\n");
		expect(
			seasonNumberHits(source, TYPESCRIPT).map((hit) => [
				hit.lineNumber,
				hit.match,
			])
		).toEqual([
			[3, "Season 2"],
			[4, "SEASON 3"],
		]);
	});

	test("a URL in a string and a quote in a regex open nothing", () => {
		const source = [
			'const url = "https://renown.tf/season-0"; // Season 0',
			"const quote = /\"/g; const c = 'Season 4';",
			// biome-ignore lint/suspicious/noTemplateCurlyInString: source text under test
			"const t = `a ${f({ b: 1 })} b`; // Season 5",
		].join("\n");
		expect(
			seasonNumberHits(source, TYPESCRIPT).map((hit) => hit.match)
		).toEqual(["Season 4"]);
	});

	test("SourcePawn strings count and its comments do not", () => {
		const source = [
			'#define LINE "SEASON 0 IS LIVE" // Season 9',
			"/* Season 1 */ char c = '\"';",
		].join("\n");
		expect(
			seasonNumberHits(source, SOURCEPAWN).map((hit) => hit.match)
		).toEqual(["SEASON 0"]);
		expect(withoutComments(source, SOURCEPAWN).split("\n")).toHaveLength(2);
	});

	test("ids and paths are not season numbers", () => {
		const source = 'const id = "season-0"; const p = "/season-0#part-2";';
		expect(seasonNumberHits(source, TYPESCRIPT)).toEqual([]);
	});

	test("the plugin's test files are fixtures, its other files are not", () => {
		const names = [
			"tests.inc",
			"tests_robots.inc",
			"levels_tests.inc",
			"exp_tests_sessions.inc",
			"announcements.inc",
			"contests.inc",
			"levels.inc",
		];
		expect(names.filter((name) => PLUGIN_TEST.test(name))).toEqual([
			"tests.inc",
			"tests_robots.inc",
			"levels_tests.inc",
			"exp_tests_sessions.inc",
		]);
	});
});

describe("no season number in game data, emails, the plugin or the dev mocks", () => {
	const files = scanned();

	test("every tree has files to scan", () => {
		for (const { dir } of TREES) {
			expect(files.some(({ file }) => file.startsWith(dir))).toBe(true);
		}
		expect(files.map(({ file }) => file)).toContain(
			"tools/dev-mock-notifications.ts"
		);
	});

	test("only the allowed lines name a season by its number", () => {
		const found = files.flatMap(({ file, syntax }) =>
			seasonNumberHits(readFileSync(join(REPO, file), "utf8"), syntax)
				.filter(
					(hit) =>
						!ALLOWED.some(
							(allowed) => allowed.file === file && allowed.line === hit.line
						)
				)
				.map((hit) => `${file}:${hit.lineNumber}: ${hit.line}`)
		);
		expect(found).toEqual([]);
	});

	test("every allowed line is still there", () => {
		for (const allowed of ALLOWED) {
			const lines = readFileSync(join(REPO, allowed.file), "utf8")
				.split("\n")
				.map((line) => line.trim());
			expect(lines).toContain(allowed.line);
		}
	});
});
