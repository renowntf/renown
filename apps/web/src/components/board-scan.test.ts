import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// The per-board gate, read off the source (board-gate.tsx): a new board or a
// new way to one that skips the shared helpers fails here until it uses them.

const SRC = join(import.meta.dir, "..");
const SOURCE_FILE = /\.tsx?$/;
/** Tests and the fakes only tests load (board-answers-fake.ts and so on). */
const TEST_FILE = /\.test\.tsx?$|-fakes?\.tsx?$/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return sourceFiles(path);
		}
		return SOURCE_FILE.test(name) && !TEST_FILE.test(name) ? [path] : [];
	});
}

const FILES = sourceFiles(SRC).map((path) => ({
	path: relative(SRC, path).replaceAll("\\", "/"),
	text: readFileSync(path, "utf8"),
}));

/** Builds an address of a board page, or moves to one. */
const BUILDS_BOARD_LINK =
	/recordsHref\(|boardHref\(|levelBoardHref\(|MAPS_HREF|runSharePath\(|["'`]\/(stats|records)["'`/?#]|onOpenRecords|onOpenTab\(["']stats/;
/** Shows a way in only while it leads to rows. */
const WAY_IN =
	/useWayIn\(|<RecordsLink\b|<RecordsTab\b|<MapLink\b|PlainLink|boardPathOpen\(|boardsKnown\(|boardPlaceOpen\(|boardPageOpen\(|useBoardTabs\(/;
/** Files that write addresses but show none themselves: the route tables,
 *  the pages behind the proxy's 404, the screens that only render inside an
 *  open board page, and the gate itself. */
const NO_WAY_IN_HERE = [
	/^app\/(stats|records)\//,
	/^components\/(board-gate|records-routes|level-boards-view|use-portal-nav|renown-portal)\.tsx?$/,
	/^components\/portal\/(portal-routes|portal-screens|records-board-rows)\.tsx?$/,
	/^components\/shell\/use-board-tabs\.ts$/,
	/^lib\/records-proxy\.ts$/,
	// Links only to Records and its Maps, catalog pages open with no rows
	// (anyPageOpen): the system menu's Pages, the old-address redirects, the lost-pages check.
	/^lib\/(site-links|old-addresses|route-links|link-scan)\.ts$/,
	// The 404 page links to Records itself, which always holds the wall of maps.
	/^app\/not-found\.tsx$/,
];

/** Classes that draw a link as a button or a pill: closed, it would be a
 *  dead button, so RecordsLink needs `action` to leave it out. */
const BUTTON_LOOK = /rn-btn|rc-card__maplink/;
const ACTION_PROP = /\baction\b/;

/** Reads rows a game server reported. */
const READS_BOARD_ROWS =
	/useTimerAnswer\(|useGauntletBoard\(|useCompletionists\(|useStatBoard\(|useCommunityStats\(|usePlayerStatSheet\(|useLevelBoard\(|usePlayerLevels\(|useLevelsLoad\(|usePlayerWeaponMastery\(|useRecentFeed\(|useMapRunStats\(|mapsRead\b|\.leaderboards\[|\.recentRuns\b|liveServers\(/;
/** Leaves a board out while it has no rows. */
const GATES_BOARD =
	/<Board\b|useBoardShown\(|useBoardsShown\(|useBoardOpen\(|useStatsTabs\(|useLeaderboardScopes\(|useLevelChoices\(/;
/** Screens that read board rows but show no board: each says why. */
const NOT_A_BOARD = [
	// The merc's own Collector's Book, levels and coins: not a board.
	/^components\/portal\/(achievements-levels|achievements-view|collector-book-level|prestige-strip)\.tsx$/,
	// The signed-in merc's own loadout, contracts and season (not boards);
	// their run lines and Top mercs are checked in board-screens.test.tsx.
	/^components\/portal\/(loadout-view|loadout-view-panels|contracts-view[\w-]*|season-event-view|class-levels|weapon-mastery-view)\.tsx$/,
	// The run report and its debrief show one run of the merc's own.
	/^components\/portal\/(match-result|run-debrief|run-scoreboard)\.tsx$/,
	// Runs that do not count: drawn only inside records-board.tsx's <Board>,
	// for a merc who turned the switch on.
	/^components\/portal\/records-invalid\.tsx$/,
	// The lobby's live board shows the merc's own party.
	/^components\/(lobby|squad)\//,
	// The status strip's wire: a line per row, no line and no panel with none.
	/^components\/shell\/news-wire\.tsx$/,
	// The merc's own stat tiles, picked by them: not a board.
	/^components\/profile-hero\/my-profile-stats\.tsx$/,
	// Hands the server's answers to the hub, which gates them; draws nothing.
	/^components\/records-seed\.tsx$/,
];

/** A board that waits on screen: a loading podium or a records notice. */
const BOARD_WAITS =
	/RecordsLoading|RecordsUnavailable|<Podium[^>]*\bloading\b|openLabel=/;

/** The owner's list of words for an empty board (8 Dec 2026). */
const EMPTY_BOARD_WORDS =
	/No time yet|be the first|This board is empty|No runs on record|No runs logged|No names on the board|No Gauntlet runs|No totals yet|Up for grabs|Nobody is ranked|Nobody has finished|No records yet|Not ranked yet|No timed runs yet|No personal bests yet|No class levels on record|Records open with the first|Opening the record books|Nobody here yet|Climb the board to take it|Not deployed here yet/;

describe("no ungated way to the boards", () => {
	test("every file that links to a board page reads the way in", () => {
		const ungated = FILES.filter(
			({ path, text }) =>
				BUILDS_BOARD_LINK.test(text) &&
				!WAY_IN.test(text) &&
				!NO_WAY_IN_HERE.some((rule) => rule.test(path))
		).map(({ path }) => path);
		expect(ungated).toEqual([]);
	});

	test("a records link drawn as a button is left out while closed", () => {
		const dead = FILES.flatMap(({ path, text }) =>
			[...text.matchAll(/<RecordsLink\b[^>]*>/g)]
				.map(([tag]) => tag)
				.filter((tag) => BUTTON_LOOK.test(tag) && !ACTION_PROP.test(tag))
				.map((tag) => `${path}: ${tag.replace(/\s+/g, " ")}`)
		);
		expect(dead).toEqual([]);
	});
});

describe("a way in opens once its answer is there", () => {
	// A store that hands React only a counter leaves the data itself in the
	// module. The React Compiler cannot see that read change, so the first
	// answer, "no page", stayed: no name on any board opened its profile.
	test("no store is read beside its own snapshot", () => {
		const unread = FILES.filter(({ text }) =>
			/^\s*useSyncExternalStore\(/m.test(text)
		).map(({ path }) => path);
		expect(unread).toEqual([]);
	});
});

describe("no board without the gate", () => {
	test("every screen that shows game-server rows leaves itself out with none", () => {
		const ungated = FILES.filter(
			({ path, text }) =>
				path.endsWith(".tsx") &&
				READS_BOARD_ROWS.test(text) &&
				!GATES_BOARD.test(text) &&
				!NOT_A_BOARD.some((rule) => rule.test(path))
		).map(({ path }) => path);
		expect(ungated).toEqual([]);
	});

	test("no board says it is empty", () => {
		const speaking = FILES.filter(({ text }) =>
			EMPTY_BOARD_WORDS.test(text)
		).map(({ path, text }) => `${path}: ${text.match(EMPTY_BOARD_WORDS)}`);
		expect(speaking).toEqual([]);
	});

	test("no board waits on screen: no loading podium or records notice", () => {
		const waiting = FILES.filter(({ text }) => BOARD_WAITS.test(text)).map(
			({ path }) => path
		);
		expect(waiting).toEqual([]);
	});
});
