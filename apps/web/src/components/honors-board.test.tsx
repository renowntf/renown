import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { HONOR_RULES, type HonorsAnswer } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import {
	fakeBoardScreens,
	forgetScreens,
	render,
	withBoards,
} from "./board-screens-fakes";
import type * as HonorsModule from "./portal/honors";
import type * as SideModule from "./portal/stats-side";
import type * as StoreModule from "./records-gate-store";
import type * as ReadModule from "./use-honors";

// Daily honours on the site (portal/honors.tsx): the board on Records >
// Leaderboards and the title on a merc's card. Example data only: the mercs
// below are made up.

let store: typeof StoreModule;
let read: typeof ReadModule;
let honorsModule: typeof HonorsModule;
let Side: typeof SideModule.StatsSide;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	read = await import("./use-honors");
	honorsModule = await import("./portal/honors");
	({ StatsSide: Side } = await import("./portal/stats-side"));
});

afterEach(forgetScreens);

const ONE = "76561198000000081";
const TWO = "76561198000000082";

function today(holders: HonorsAnswer["holders"]): HonorsAnswer {
	return {
		day: "2026-12-29",
		endsAt: "2026-12-31T00:10:00.000Z",
		holders,
		warlordXpPercent: HONOR_RULES.warlordXpPercent,
		xpCapPercent: HONOR_RULES.xpCapPercent,
		xpPercent: HONOR_RULES.xpPercent,
	};
}

function held(honorId: string, steamId: string, value: number) {
	return {
		displayName: steamId === ONE ? "Example Merc One" : "Example Merc Two",
		honorId,
		steamId,
		value,
		wonOn: "2026-12-29",
	};
}

const HOLDERS = [
	held("scrap-king", ONE, 1412),
	held("warlord-eu-central", ONE, 48_300),
	held("moneybags", TWO, 18_450),
];

describe("Daily honours", () => {
	test("nobody holds one: no board", () => {
		const { HonorsBoard } = honorsModule;
		answer(store.gateRead, only("runs"));
		expect(render(<HonorsBoard honors={today([])} />)).toBe("");
	});

	test("the board: Warlords first, the number and the extra XP", () => {
		const { HonorsBoard } = honorsModule;
		answer(store.gateRead, only("runs"));
		const html = render(<HonorsBoard honors={today(HOLDERS)} />);
		expect(html.indexOf("Europe Warlord")).toBeLessThan(
			html.indexOf("Scrap King")
		);
		expect(html).toContain("1,412 robots destroyed");
		expect(html).toContain("+10% XP");
		expect(html).toContain("+5% XP");
	});

	test("on the side of the leaderboards, alone while it is the only board", () => {
		const snapshot = withBoards({});
		answer(store.gateRead, only("runs"));
		expect(render(<Side snapshot={snapshot} />)).toBe("");
		answer(read.honorsRead, today(HOLDERS));
		const html = render(<Side snapshot={snapshot} />);
		expect(html).toContain('data-testid="honors-board"');
		expect(html).not.toContain("Latest runs");
	});

	test("a card shows the one worn, the merc's page all of them", () => {
		const { HeldTitles } = honorsModule;
		expect(render(<HeldTitles steamId={ONE} />)).toBe("");
		answer(read.honorsRead, today(HOLDERS));
		const worn = render(<HeldTitles steamId={ONE} />);
		expect(worn).toContain("Europe Warlord");
		expect(worn).not.toContain("Scrap King");
		expect(worn).not.toContain("% XP");
		const all = render(<HeldTitles all steamId={ONE} />);
		expect(all).toContain("Scrap King");
		expect(all).toContain("+15% XP");
		expect(render(<HeldTitles steamId="76561198000000083" />)).toBe("");
		expect(render(<HeldTitles steamId={null} />)).toBe("");
	});
});
