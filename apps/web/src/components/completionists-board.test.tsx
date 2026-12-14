import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type { CompletionistsAnswer } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import {
	EMPTY_WORDS,
	fakeBoardScreens,
	forgetScreens,
	render,
	withBoards,
} from "./board-screens-fakes";
import type * as BoardModule from "./portal/stats-completionists";
import type * as SideModule from "./portal/stats-side";
import type * as StoreModule from "./records-gate-store";

// The Completionists board on Records > Leaderboards (stats-completionists
// .tsx): with no rows, nothing at all; with rows, "cleared / total" and a
// Full clear mark. Example data only: the mercs below are made up.

const given: { value: CompletionistsAnswer | null } = { value: null };

let store: typeof StoreModule;
let Completionists: typeof BoardModule.CompletionistsBoard;
let Side: typeof SideModule.StatsSide;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	const real = await import("./use-completionists");
	mock.module("./use-completionists", () => ({
		...real,
		useCompletionists: () =>
			given.value
				? { data: given.value, status: "ready" }
				: { data: null, status: "loading" },
	}));
	store = await import("./records-gate-store");
	({ CompletionistsBoard: Completionists } = await import(
		"./portal/stats-completionists"
	));
	({ StatsSide: Side } = await import("./portal/stats-side"));
});

afterEach(() => {
	forgetScreens();
	given.value = null;
});

const AT = "2026-11-20T13:17:00.000Z";

function board(rows: CompletionistsAnswer["rows"]): CompletionistsAnswer {
	return { generatedAt: AT, rows, total: 3 };
}

const FULL = {
	cleared: 3,
	displayName: "Example Merc One",
	full: true,
	lastClearAt: "2026-11-20T12:17:00.000Z",
	rank: 1,
	steamId: "76561198000000081",
};
const PART = {
	cleared: 2,
	displayName: "Example Merc Two",
	full: false,
	lastClearAt: "2026-11-20T13:07:00.000Z",
	rank: 2,
	steamId: "76561198000000082",
};

describe("Completionists", () => {
	test("zero rows: nothing, the runs kind open or not", () => {
		expect(render(<Completionists board={board([])} />)).toBe("");
		answer(store.gateRead, only("runs"));
		expect(render(<Completionists board={board([])} />)).toBe("");
	});

	test("rows while no run is on record: nothing", () => {
		answer(store.gateRead, only("leaderboards", "servers"));
		expect(render(<Completionists board={board([FULL])} />)).toBe("");
	});

	test("rows: the note says what it ranks, a mark for a full clear", () => {
		answer(store.gateRead, only("runs"));
		const html = render(<Completionists board={board([FULL, PART])} />);
		expect(html).toContain('aria-label="Completionists"');
		// The note says what the board ranks, not only how many missions run.
		expect(html).toContain("Top 25 by missions cleared this rotation");
		expect(html).not.toContain("3 missions in rotation");
		expect(html).toContain("Example Merc One");
		expect(html).toContain("3 / 3");
		expect(html).toContain("2 / 3");
		expect(html).toContain("1 h ago");
		expect(html).toContain("10 min ago");
		expect(html.match(/Full clear/g)).toHaveLength(1);
		expect(html).not.toMatch(EMPTY_WORDS);
	});

	test("on the side of the leaderboards, alone while it is the only board", () => {
		const snapshot = withBoards({});
		answer(store.gateRead, only("runs"));
		expect(render(<Side snapshot={snapshot} />)).toBe("");
		given.value = board([PART]);
		const html = render(<Side snapshot={snapshot} />);
		expect(html).toContain('class="sv-side"');
		expect(html).toContain('data-testid="completionists-board"');
		expect(html).not.toContain("Latest runs");
		expect(html).not.toContain("Right now");
	});
});
