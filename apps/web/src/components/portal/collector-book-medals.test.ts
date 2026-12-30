import { beforeAll, describe, expect, test } from "bun:test";
import {
	COLLECTOR_POINTS,
	getPortalSnapshot,
	type PortalSnapshot,
	SEASON_CONTRACTS,
	SMISSMAS_CONTRACTS,
} from "@renown/game-data";

import type { medalsChapter as medalsChapterType } from "./collector-book-medals";

// The season medals and Smissmas stamps a merc has earned are kept by the
// API. The Book drew them from the season board alone, so they went when the
// season or the holiday was over, and their Collector points with them.

let medalsChapter: typeof medalsChapterType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ medalsChapter } = await import("./collector-book-medals"));
}, 30_000);

const FEBRUARY = new Date("2027-02-10T12:00:00Z");
const NAUGHTY = "smissmas-naughty-list";

/** The stamps set of the Medals chapter, or undefined when it has none. */
function stamps(extra: Partial<PortalSnapshot>, authenticated = true) {
	const snapshot = { ...getPortalSnapshot(FEBRUARY), ...extra };
	return medalsChapter(snapshot, authenticated, null).sets.find(
		(set) => set.id === "smissmas-stamps"
	)?.items;
}

describe("Smissmas stamps", () => {
	test("an earned one stays in the Book after the holiday", () => {
		const items = stamps({ smissmasStamps: [NAUGHTY] });
		expect(items).toHaveLength(1);
		expect(items?.[0]).toMatchObject({
			id: `smissmas-stamp-${NAUGHTY}`,
			owned: true,
			points: COLLECTOR_POINTS.medal,
		});
		expect(items?.[0]?.progress?.value).toBe(items?.[0]?.progress?.goal ?? -1);
	});

	test("without one there is no set out of season, nor for a guest", () => {
		expect(stamps({})).toBeUndefined();
		expect(stamps({ smissmasStamps: [] })).toBeUndefined();
		expect(stamps({ smissmasStamps: [NAUGHTY] }, false)).toBeUndefined();
	});

	test("on the season board every stamp has one mount, the kept ones filled", () => {
		const items = stamps({
			seasonContracts: SMISSMAS_CONTRACTS,
			smissmasStamps: [NAUGHTY],
		});
		expect(items?.map((item) => item.id)).toEqual(
			SMISSMAS_CONTRACTS.map((contract) => `smissmas-stamp-${contract.id}`)
		);
		expect(items?.filter((item) => item.owned).map((item) => item.id)).toEqual([
			`smissmas-stamp-${NAUGHTY}`,
		]);
	});
});

describe("Season medals", () => {
	const KILL_FEED = "season-kill-feed";
	const TANKS = "season-tank-buster";
	const season = getPortalSnapshot(FEBRUARY).season.number;

	function medalSets(extra: Partial<PortalSnapshot>, authenticated = true) {
		const snapshot = {
			...getPortalSnapshot(FEBRUARY),
			seasonContracts: SEASON_CONTRACTS,
			...extra,
		};
		return medalsChapter(snapshot, authenticated, null).sets.filter((set) =>
			set.id.startsWith("season-medals")
		);
	}
	const ownedIds = (sets: ReturnType<typeof medalSets>) =>
		sets.map((set) =>
			set.items.filter((item) => item.owned).map((item) => item.id)
		);

	test("an earlier season's medals stay, under their season", () => {
		const sets = medalSets({
			seasonMedals: [
				{ contractId: KILL_FEED, season: season - 2 },
				{ contractId: KILL_FEED, season: season - 1 },
				{ contractId: TANKS, season: season - 1 },
				{ contractId: KILL_FEED, season },
			],
		});
		expect(sets.map((set) => set.title)).toEqual([
			"Season medals",
			`Season ${season - 1} medals`,
			`Season ${season - 2} medals`,
		]);
		// The same contract in three seasons is three medals.
		expect(ownedIds(sets)).toEqual([
			[`medal-${KILL_FEED}`],
			[
				`medal-${KILL_FEED}-season-${season - 1}`,
				`medal-${TANKS}-season-${season - 1}`,
			],
			[`medal-${KILL_FEED}-season-${season - 2}`],
		]);
		expect(sets[1]?.items[0]?.points).toBe(COLLECTOR_POINTS.medal);
	});

	test("last season's full count is not this season's medal", () => {
		const full = SEASON_CONTRACTS.map((contract) => ({
			...contract,
			progress: contract.goal,
		}));
		const [now] = medalSets({
			seasonContracts: full,
			seasonMedals: [{ contractId: KILL_FEED, season: season - 1 }],
		});
		expect(now?.items.some((item) => item.owned)).toBe(false);
		expect(now?.items[0]?.progress?.value).toBe(0);
		// Without the API's list the count is all there is.
		const [unread] = medalSets({ seasonContracts: full });
		expect(unread?.items.every((item) => item.owned)).toBe(true);
	});

	test("a medal stays when Admin takes its contract off the board", () => {
		const sets = medalSets({
			seasonContracts: SEASON_CONTRACTS.filter(({ id }) => id !== TANKS),
			seasonMedals: [{ contractId: TANKS, season }],
		});
		expect(ownedIds(sets)).toEqual([[], [`medal-${TANKS}-season-${season}`]]);
	});

	test("a guest sees none", () => {
		const seasonMedals = [{ contractId: KILL_FEED, season: season - 1 }];
		expect(ownedIds(medalSets({ seasonMedals }, false))).toEqual([[]]);
	});
});
