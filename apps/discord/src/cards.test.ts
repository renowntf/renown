import { beforeEach, describe, expect, test } from "bun:test";

import { cardRequestOf, loadCard } from "./card-load";
import { CARD_REFRESH_MS, cardUrl } from "./card-request";
import { cardText, profileCard, rankCard } from "./cards";
import { ada, ben, type FakeState, fakeData, fakeState, SITE } from "./fakes";
import { plain } from "./style";

// The bot's picture cards: the address an answer points Discord at, the
// address read back by the API, and the words each card shows (fake data).

/** The five minute step, then a short hash of the look. */
const LOOK_VERSION = /^\d+-[0-9a-f]{8}$/;
const TIER_ART = /^\/assets\/tf2\/casual-tier\d\.png$/;
/** The rank line names the prestige once and leaves the tier number out. */
const RANK_LINE = /^Rank [\d,]+(, Prestige [IVX]+)?$/;

let state: FakeState;

beforeEach(() => {
	state = fakeState();
});

function load(query: string) {
	const request = cardRequestOf(new URLSearchParams(query));
	return request ? loadCard(fakeData(state), request) : Promise.resolve(null);
}

describe("card addresses", () => {
	test("ids only, in a fixed order, with a five minute refresh", () => {
		const now = 1_800_000_000_000;
		expect(cardUrl(SITE, { kind: "rank", steamId: ada.steamId }, { now })).toBe(
			`${SITE}/discord/card?kind=rank&steam=${ada.steamId}&v=${Math.floor(now / CARD_REFRESH_MS)}`
		);
		expect(
			cardUrl(
				SITE,
				{
					kind: "board",
					query: { board: "class", classId: "soldier", country: "SG" },
				},
				{ now }
			)
		).toStartWith(
			`${SITE}/discord/card?kind=board&board=class&country=SG&class=soldier&v=`
		);
	});

	test("another look is another address, the same look the same one", () => {
		const now = 1_800_000_000_000;
		const address = (worn: string[]) =>
			cardUrl(SITE, { kind: "locker", steamId: ada.steamId }, { now, worn });
		expect(address(["a"])).toBe(address(["a"]));
		expect(new Set([[], ["a"], ["b"], ["a", "b"]].map(address)).size).toBe(4);
		expect(new URL(address(["a"])).searchParams.get("v")).toMatch(
			LOOK_VERSION
		);
	});

	test("an address the API reads back; anything else names no card", () => {
		expect(
			cardRequestOf(
				new URLSearchParams(`kind=class&steam=${ada.steamId}&class=medic`)
			)
		).toEqual({
			classId: "medic",
			kind: "class",
			steamId: ada.steamId,
		});
		for (const query of [
			"",
			"kind=secret",
			"kind=rank",
			"kind=rank&steam=12345",
			`kind=class&steam=${ada.steamId}&class=civilian`,
			"kind=board&board=elo",
			"kind=board&board=class",
			"kind=bars&steam=76561198000007001",
		]) {
			expect(cardRequestOf(new URLSearchParams(query))).toBeNull();
		}
	});
});

describe("card words", () => {
	test("rank: levels, stars, places and the tier badge", async () => {
		const card = await load(`kind=rank&steam=${ada.steamId}`);
		expect(card?.title).toBe("Example Ada");
		expect(card?.kicker).toBe("Rank | SG");
		expect(card?.stats).toEqual([
			{ label: "Career level", value: "42" },
			{ label: "Season 1 level", value: "17" },
			{ label: "Stars", value: "2 ★" },
		]);
		expect(card?.lines?.[0]).toMatch(RANK_LINE);
		expect(card?.lines?.[0]).not.toContain("tier");
		expect(card?.lines?.[1]).toBe("Board places: career 3rd");
		expect(card?.portrait).toMatch(TIER_ART);
	});

	test("profile: worn title, showcase and main stats", async () => {
		const card = await load(`kind=profile&steam=${ada.steamId}`);
		expect(card?.lines?.[0]).toStartWith('"Example Title"');
		expect(card?.lines?.[1]).toBe("Showcase: Soldier mastery, rank 3");
		expect(card?.stats).toContainEqual({
			label: "Robots destroyed",
			value: "800",
		});
		expect(card?.stats).toContainEqual({ label: "Season level", value: "17" });
	});

	test("a new merc's cards show only what they have, no empty chips", async () => {
		const data = fakeData(state);
		const rank = await data.rank(ben);
		const profile = await data.profile(ben);
		if (!(rank && profile)) {
			throw new Error("the fakes know Ben");
		}
		const fresh = profileCard({
			...profile,
			showcase: [],
			stats: null,
			titles: [],
		});
		for (const card of [rankCard({ ...rank, stars: 0 }), fresh]) {
			const words = JSON.stringify(card);
			expect(words).not.toContain("No stars");
			expect(words).not.toContain("No titles");
			expect(card.stats?.every((stat) => stat.value !== "0")).toBe(true);
			expect(card.stats?.length).toBe(2);
		}
		expect(fresh.lines).toHaveLength(1);
	});

	test("stats: four plates, and a merc with no games yet", async () => {
		const played = await load(`kind=stats&steam=${ada.steamId}`);
		expect(played?.stats).toContainEqual({ label: "Best wave", value: "31" });
		expect(played?.stats).toContainEqual({
			label: "Time played",
			value: "10h 0m",
		});
		const fresh = await load(`kind=stats&steam=${ben.steamId}`);
		expect(fresh?.lines).toEqual(["No games on a Renown server yet."]);
		expect(fresh?.stats).toBeUndefined();
	});

	test("class: level, best weapon and the class icon", async () => {
		const card = await load(`kind=class&steam=${ada.steamId}&class=soldier`);
		expect(card?.kicker).toBe("Soldier");
		expect(card?.lines).toEqual([
			"Best weapon: Rocket Launcher, Lv 9, Hale's Own",
		]);
		expect(card?.portrait).toBe("/assets/tf2/class-soldier.png");
		expect(card?.stats?.[0]).toEqual({ label: "Level", value: "12" });
	});

	test("board: the top 10 only, with values as people read them", async () => {
		state.boards.set(
			"season",
			Array.from({ length: 12 }, (_, index) => ({
				country: index === 0 ? "sg" : null,
				displayName: `Example ${index + 1}`,
				place: index + 1,
				unit: "level",
				value: 100 - index,
			}))
		);
		const card = await load("kind=board&board=season");
		expect(card?.title).toBe("Board season");
		expect(card?.rows).toHaveLength(10);
		expect(card?.rows?.[0]).toEqual({
			country: "SG",
			name: "Example 1",
			place: 1,
			value: "Lv 100",
		});
		expect(card?.rows?.[3]?.value).toBe("Lv 97");
		expect(await load("kind=board&board=wave")).toBeNull();
	});

	test("locker: what is worn and the earned counts", async () => {
		state.owned.set(ada.steamId, ["smissmas-hat-santa-2026"]);
		state.equipped.set(ada.steamId, { hat: "smissmas-hat-santa-2026" });
		const card = await load(`kind=locker&steam=${ada.steamId}`);
		expect(card?.lines).toEqual(["Wearing Genuine Santa Hat 2026"]);
		expect(card?.stats?.[0]).toEqual({ label: "Earned", value: "1" });
	});

	test("an unknown merc has no card", async () => {
		expect(await load("kind=rank&steam=76561198000009999")).toBeNull();
	});

	test("a name is one plain line on a card, clipped", () => {
		expect(cardText("Example\n*Ben*​ <@1>")).toBe("Example *Ben* <@1>");
		expect(cardText("x".repeat(60), 10)).toBe(`${"x".repeat(9)}…`);
	});

	test("the game's chat color codes never show in a name", () => {
		expect(cardText("<#ef8141>Example Ben")).toBe("Example Ben");
		expect(cardText("{#FF0000ff}Ada</#ef8141> Two")).toBe("Ada Two");
		expect(plain("<#ef8141>Example_Ben")).toBe("Example\\_Ben");
		expect(cardText("<#nothex>Ben")).toBe("<#nothex>Ben");
	});
});
