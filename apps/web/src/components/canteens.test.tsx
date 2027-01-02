import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type {
	CanteenUse,
	MatchSquadMerc,
	RunCanteens,
	RunSession,
} from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import {
	fakeBoardScreens,
	forgetScreens,
	RUN,
	render,
	SNAPSHOT,
} from "./board-screens-fakes";
import type * as CanteensModule from "./portal/canteens";
import type * as ResultModule from "./portal/match-result";
import type * as StoreModule from "./records-gate-store";

// Canteens by kind on the run report and on a merc's stats; a run from
// before the kinds shows its totals alone. Example data only.

const CANTEENS: RunCanteens = {
	bots: { shared: {}, used: {} },
	shared: { crits: 1 },
	used: { crits: 4, uber: 2 },
	waves: [
		{ shared: {}, used: { uber: 2 }, wave: 2 },
		{ shared: { crits: 1 }, used: { crits: 4 }, wave: 5 },
	],
};
const SCOREBOARD = { canteensShared: 1, canteensUsed: 6 };
const BOTS: CanteenUse = { shared: {}, used: { ammo: 7 } };

function merc(
	displayName: string,
	canteens?: MatchSquadMerc["canteens"]
): MatchSquadMerc {
	return {
		avatarUrl: null,
		...(canteens ? { canteens } : {}),
		classId: null,
		damage: null,
		displayName,
		healing: null,
		playerId: displayName,
		robots: null,
		you: displayName === "Ada",
	};
}

let store: typeof StoreModule;
let Panel: typeof CanteensModule.CanteenPanel;
let Career: typeof CanteensModule.CareerCanteens;
let Result: typeof ResultModule.MatchResultPanel;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	({ CanteenPanel: Panel, CareerCanteens: Career } = await import(
		"./portal/canteens"
	));
	({ MatchResultPanel: Result } = await import("./portal/match-result"));
});

afterEach(forgetScreens);

/** The text of one block: "Team", a merc's name or "Bots". */
function blockOf(html: string, name: string): string {
	const start = html.indexOf(`aria-label="${name}, canteens"`);
	return start < 0 ? "" : html.slice(start, html.indexOf("</section>", start));
}

describe("canteens on the run report", () => {
	test("the team, each merc and each wave, every kind with its icon", () => {
		const html = render(
			<Panel
				bots={BOTS}
				run={{ canteens: CANTEENS, scoreboard: SCOREBOARD }}
				squad={[
					merc("Ada", { kinds: CANTEENS, shared: 1, used: 6 }),
					merc("Ben", {
						kinds: { shared: {}, used: { crits: 3 }, waves: [] },
						shared: 0,
						used: 3,
					}),
					merc("Cy"),
				]}
			/>
		);
		const team = blockOf(html, "Team");
		expect(team).toContain("7 Crits");
		expect(team).toContain("2 ÜberCharge");
		expect(team).toContain("1 Crits");
		expect(team).not.toContain("Ammo Refill");
		expect(blockOf(html, "Ada")).toContain("4 Crits");
		expect(blockOf(html, "Ben")).toContain("3 Crits");
		expect(blockOf(html, "Ben")).not.toContain("Shared");
		// A merc who used none has no block.
		expect(blockOf(html, "Cy")).toBe("");
		expect(blockOf(html, "Bots")).toContain("7 Ammo Refill");
		expect(html).toContain('src="/assets/tf2/canteens/crits.webp"');
		expect(html).toContain("Wave 2");
		expect(html).toContain("Wave 5");
	});

	test("an older run has its totals, and no kind is guessed", () => {
		const html = render(
			<Panel
				run={{ scoreboard: SCOREBOARD }}
				squad={[merc("Ada", { shared: 1, used: 6 })]}
			/>
		);
		const ada = blockOf(html, "Ada");
		expect(ada).toContain("6 canteens");
		expect(ada).toContain("1 canteen<");
		expect(html).not.toContain("/assets/tf2/canteens/");
		expect(html).not.toContain("Canteens per wave");
	});

	test("a team with an older server's merc says how many kinds it lacks", () => {
		const html = render(
			<Panel
				run={{}}
				squad={[
					merc("Ada", { kinds: CANTEENS, shared: 1, used: 6 }),
					merc("Ben", { shared: 0, used: 2 }),
				]}
			/>
		);
		expect(blockOf(html, "Team")).toContain("2 more, kind unknown");
	});

	test("no canteens: nothing", () => {
		expect(render(<Panel run={{}} squad={[merc("Ada")]} />)).toBe("");
	});

	test("an API from before them: the reader's own totals", () => {
		answer(store.gateRead, only("runs"));
		const run: RunSession = { ...RUN, scoreboard: SCOREBOARD };
		const html = render(
			<Result runOverride={run} snapshot={SNAPSHOT} squad={[merc("Ada")]} />
		);
		expect(blockOf(html, "You")).toContain("6 canteens");
		expect(
			render(<Result runOverride={RUN} snapshot={SNAPSHOT} />)
		).not.toContain('data-testid="run-canteens"');
	});
});

describe("canteens on a merc's stats", () => {
	test("the kind used most, and the count of each", () => {
		const html = render(<Career canteens={CANTEENS} />);
		expect(html).toContain("Most used: Crits");
		expect(html).toContain("4 Crits");
		expect(html).toContain("2 ÜberCharge");
	});

	test("no run that counted kinds: nothing", () => {
		expect(render(<Career />)).toBe("");
	});
});
