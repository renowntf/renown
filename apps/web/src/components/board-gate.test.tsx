import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import {
	type BoardKindId,
	NO_BOARD_KINDS,
	NO_LEVEL_PICKS,
	type TimerIndex,
} from "@renown/game-data";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
	answer,
	fakeSharedModule,
	forgetAnswers,
	only,
} from "./board-answers-fake";
import type * as EntitiesModule from "./board-entities-store";
import type * as GateModule from "./board-gate";
import type * as LinksModule from "./records-gate-links";
import type * as StoreModule from "./records-gate-store";
import type * as SharedModule from "./shared-answer";
import type * as DockModule from "./shell/shell-tabs";
import {
	menuTabs,
	NO_SEASON_TAB,
	type PortalTab,
	RECORDS_TABS,
} from "./shell/tabs";
import type * as BoardTabsModule from "./shell/use-board-tabs";

// The per-board gate's helpers as the screens use them (board-gate.tsx): a
// board with no rows renders nothing, a way in shows only while what it
// leads to has rows, and a page known closed ends on the not-found page.
// Every kind, zero rows and one row. Example data only.

let store: typeof StoreModule;
let gate: typeof GateModule;
let entities: typeof EntitiesModule;
let shared: typeof SharedModule;
let dockSlots: typeof DockModule.dockSlots;
let useBoardTabs: typeof BoardTabsModule.useBoardTabs;
let RecordsGateLinks: typeof LinksModule.RecordsGateLinks;

const realFetch = globalThis.fetch;
const MERC = "76561198000000001";

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	const real = await import("./shared-answer");
	mock.module("./shared-answer", () => fakeSharedModule(real));
	shared = await import("./shared-answer");
	store = await import("./records-gate-store");
	entities = await import("./board-entities-store");
	gate = await import("./board-gate");
	({ dockSlots } = await import("./shell/shell-tabs"));
	({ useBoardTabs } = await import("./shell/use-board-tabs"));
	({ RecordsGateLinks } = await import("./records-gate-links"));
});

afterEach(() => {
	globalThis.fetch = realFetch;
	forgetAnswers();
	store.forgetRecordsGateAnswer();
	entities.forgetBoardEntities();
});

function render(node: ReactNode): string {
	return renderToStaticMarkup(node);
}

/** Renders a hook's answer as text. */
function hookText(read: () => unknown): string {
	function Probe() {
		return <>{JSON.stringify(read())}</>;
	}
	return render(<Probe />).replaceAll("&quot;", '"');
}

const ONE_TIME: TimerIndex = {
	missions: [
		{
			finishers: 1,
			mapId: "mvm_mannworks",
			missionId: "mvm_mannworks_adv",
			record: {
				finishedAt: "2026-12-08T00:00:00.000Z",
				gapMs: 0,
				place: 1,
				points: 100,
				runId: "srv:r1",
				splitsMs: [1000],
				squad: [],
				timeMs: 1000,
			},
			seasonRecord: null,
			title: "Mannworks",
			track: "mission",
			waves: 6,
			you: null,
		},
	],
	seasonId: "s1",
};

describe("the gate's one read", () => {
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

	function answerGate(body: unknown, status = 200) {
		const urls: string[] = [];
		globalThis.fetch = ((input: URL) => {
			urls.push(input.toString());
			return Promise.resolve(Response.json(body, { status }));
		}) as typeof fetch;
		return urls;
	}

	test("starts closed, then holds each kind as the API says", async () => {
		const urls = answerGate({ kinds: { runs: true }, open: true });
		expect(store.gateRead.get()).toEqual({
			answered: false,
			value: NO_BOARD_KINDS,
		});
		const stop = store.gateRead.watch(() => undefined);
		await settle();
		expect(store.gateRead.get()).toEqual({
			answered: true,
			value: only("runs"),
		});
		expect(new URL(urls[0] ?? "").pathname).toBe("/api/renown/records/open");
		stop();
	});

	test.each([
		["the old answer", { open: true }, 200],
		["an error", { kinds: { runs: true } }, 503],
	])("stays closed on %s", async (_case, body, status) => {
		answerGate(body, status);
		const stop = store.gateRead.watch(() => undefined);
		await settle();
		expect(store.gateRead.get().value).toEqual(NO_BOARD_KINDS);
		stop();
	});

	test("asks the API once per page", async () => {
		const urls = answerGate({ kinds: {}, open: false });
		const stops = [1, 2, 3].map(() => store.gateRead.watch(() => undefined));
		await settle();
		expect(urls).toHaveLength(1);
		for (const stop of stops) {
			stop();
		}
	});

	test("the real store's server HTML is unanswered", () => {
		expect(store.gateRead.unanswered.answered).toBe(false);
		expect(shared.sharedRead("/x", () => 1, 0).unanswered).toEqual({
			answered: false,
			value: 0,
		});
	});
});

describe("a board", () => {
	test("zero rows, or its kind closed, or not answered: nothing at all", () => {
		const board = (
			<gate.Board kind="runs" rows={[1]}>
				<h2>Latest runs</h2>
			</gate.Board>
		);
		expect(render(board)).toBe("");
		answer(store.gateRead, only("timer"));
		expect(render(board)).toBe("");
		answer(store.gateRead, only("runs"));
		expect(
			render(
				<gate.Board kind="runs" rows={[]}>
					<h2>Latest runs</h2>
				</gate.Board>
			)
		).toBe("");
	});

	test("one row of every kind: the board as it is", () => {
		for (const kind of Object.keys(NO_BOARD_KINDS) as BoardKindId[]) {
			answer(store.gateRead, only(kind));
			expect(
				render(
					<gate.Board kind={kind} rows={[1]}>
						<h2>{kind}</h2>
					</gate.Board>
				)
			).toBe(`<h2>${kind}</h2>`);
			expect(hookText(() => gate.useBoardShown(kind, 1))).toBe("true");
			expect(hookText(() => gate.useBoardShown(kind, 0))).toBe("false");
		}
	});
});

describe("ways in", () => {
	const way = (href: string | null) => hookText(() => gate.useWayIn(href));

	test("zero rows: no way to any board page, the maps aside", () => {
		// The maps are game data: the hub, its wall and every map with a
		// mission stand with no row anywhere.
		for (const href of [
			"/records",
			"/records?view=maps",
			"/records/map",
			"/records/map/mvm_mannworks",
			"/records/map/mvm_decoy",
		]) {
			expect([href, way(href)]).toEqual([href, "true"]);
		}
		for (const href of [
			"/records?view=leaderboards",
			"/records?view=achievements",
			"/records?view=gauntlet",
			"/records/map/no_such_map",
			"/records/mvm_mannworks_adv",
			`/records/player/${MERC}`,
			"/records/run/srv%3Ar1",
		]) {
			expect([href, way(href)]).toEqual([href, "false"]);
		}
		expect(way(null)).toBe("false");
		expect(way("/play")).toBe("true");
	});

	test("one run: the leaderboards, the maps as ever", () => {
		answer(store.gateRead, only("runs"));
		expect(way("/records/map")).toBe("true");
		expect(way("/records/map/mvm_mannworks")).toBe("true");
		expect(way("/records/map/mvm_decoy")).toBe("true");
		expect(way("/records?view=leaderboards")).toBe("true");
		expect(way("/records?view=ranking")).toBe("false");
	});

	test("one time: its mission, never another track or mission", () => {
		answer(store.gateRead, only("timer"));
		answer(entities.indexRead, ONE_TIME);
		expect(way("/records/mvm_mannworks_adv")).toBe("true");
		expect(way("/records/mvm_mannworks_adv?track=blitz")).toBe("false");
		expect(way("/records/mvm_decoy_adv")).toBe("false");
		expect(way("/records?view=ranking")).toBe("true");
		// No time this season: its ranking is no way in.
		expect(way("/records?view=ranking&period=s1")).toBe("false");
	});

	test("a level board: only while it has rows", () => {
		answer(store.gateRead, only("levels"));
		expect(way("/records?view=leaderboards&board=class&class=pyro")).toBe(
			"false"
		);
		answer(entities.levelPicksRead, {
			...NO_LEVEL_PICKS,
			class: ["pyro"],
			classes: true,
		});
		expect(way("/records?view=leaderboards&board=class&class=pyro")).toBe(
			"true"
		);
		expect(way("/records?view=leaderboards&board=class&class=scout")).toBe(
			"false"
		);
		expect(way("/records?view=leaderboards&board=classes")).toBe("true");
		expect(
			way("/records?view=leaderboards&board=quartermaster&class=pyro")
		).toBe("false");
	});

	test("links and tabs follow the way in", async () => {
		const parts = await import("./portal/records-parts");
		const link = (
			<parts.RecordsLink href="/records/mvm_mannworks_adv">
				Mannworks
			</parts.RecordsLink>
		);
		const tab = (
			<parts.RecordsTab href="/records?view=recent" label="Recent" on={false} />
		);
		const button = (
			<parts.RecordsLink action className="rn-btn" href="/records?view=recent">
				All recent records
			</parts.RecordsLink>
		);
		expect(render(link)).toBe("<span>Mannworks</span>");
		expect(render(tab)).toBe("");
		expect(render(button)).toBe("");
		answer(store.gateRead, only("timer", "timerFeed"));
		answer(entities.indexRead, ONE_TIME);
		expect(render(link)).toContain('href="/records/mvm_mannworks_adv"');
		expect(render(tab)).toContain('href="/records?view=recent"');
		expect(render(button)).toContain('href="/records?view=recent"');
	});

	test("a run's share: its board while it has a time", async () => {
		const { useRunSharePath } = await import("./portal/match-result");
		const run = {
			mapId: "mvm_mannworks",
			mission: "mvm_mannworks_advanced",
			mode: "rift",
		} as const;
		const share = () => hookText(() => useRunSharePath(run));
		expect(share()).toBe("null");
		answer(store.gateRead, only("timer"));
		expect(share()).toBe("null");
		const [timed] = ONE_TIME.missions;
		if (!timed) {
			throw new Error("ONE_TIME has a mission");
		}
		// The run's board is kept under its population file's name.
		answer(entities.indexRead, {
			...ONE_TIME,
			missions: [{ ...timed, missionId: "mvm_mannworks_advanced" }],
		});
		expect(share()).toBe('"/records/mvm_mannworks_advanced"');
		expect(hookText(() => useRunSharePath(undefined))).toBe("null");
	});

	test("the 404 page's links: each page while it is open", () => {
		// The hub always holds the wall of maps.
		expect(render(<RecordsGateLinks className="x" />)).toBe(
			'<a class="x" href="/records">Records</a>'
		);
		answer(store.gateRead, only("gauntlet"));
		const gauntlet = render(<RecordsGateLinks className="x" />);
		expect(gauntlet).toContain('href="/records"');
		answer(store.gateRead, only("runs"));
		const links = render(<RecordsGateLinks className="x" />);
		expect(links).toContain('href="/records"');
		expect(links).not.toContain('href="/stats"');
		answer(store.gateRead, only("levels"));
		expect(render(<RecordsGateLinks className="x" />)).toBe(
			'<a class="x" href="/records">Records</a>'
		);
	});
});

describe("menus", () => {
	test("the tabs follow their pages", () => {
		// Records always holds the wall of maps, so its tab always shows.
		expect(hookText(useBoardTabs)).toBe('["records"]');
		// Stats is part of Records: any row keeps the one tab.
		for (const kind of ["levels", "timer", "runs", "mvmStats"] as const) {
			answer(store.gateRead, only(kind));
			expect(hookText(useBoardTabs)).toBe('["records"]');
		}
	});

	test("the top menu shows the open board tabs only", () => {
		const ids = (boards: readonly PortalTab[]) =>
			menuTabs(NO_SEASON_TAB, boards).map((entry) => entry.id);
		for (const tab of RECORDS_TABS) {
			expect(ids([])).not.toContain(tab);
			expect(ids(RECORDS_TABS)).toContain(tab);
		}
		expect(ids(RECORDS_TABS).map(String)).not.toContain("stats");
		expect(menuTabs().map((entry) => entry.id)).toEqual(ids([]));
	});

	test("the phone bar keeps five slots, the Pass and the Store always", () => {
		for (const season of [false, true]) {
			const cases: readonly (readonly PortalTab[])[] = [[], RECORDS_TABS];
			for (const boards of cases) {
				const slots = dockSlots(season, boards);
				const tabs = slots.flatMap((slot) => slot.tabs);
				expect(slots).toHaveLength(5);
				expect(tabs).toContain("shop");
				expect(slots[3]?.tabs).toEqual(["pass"]);
				for (const tab of RECORDS_TABS) {
					expect(tabs.includes(tab)).toBe(boards.includes(tab));
				}
			}
		}
	});
});

describe("a page known closed", () => {
	const closed = (href: string) => hookText(() => gate.useAddressClosed(href));

	test("unknown is not closed: the server already decided", () => {
		expect(closed("/records")).toBe("false");
		expect(closed("/records/map/mvm_mannworks")).toBe("false");
	});

	test("the gate answered with no rows: every board page but the maps", () => {
		answer(store.gateRead, NO_BOARD_KINDS);
		for (const href of ["/records/map/x", "/records/x"]) {
			expect([href, closed(href)]).toEqual([href, "true"]);
		}
		for (const href of ["/records", "/records/map", "/records/map/mvm_decoy"]) {
			expect([href, closed(href)]).toEqual([href, "false"]);
		}
		expect(closed("/play")).toBe("false");
	});

	test("one row: its pages open, its things only", () => {
		answer(store.gateRead, only("runs"));
		expect(closed("/stats")).toBe("false");
		expect(closed("/records")).toBe("false");
		expect(closed("/records/mvm_mannworks_adv")).toBe("true");
		expect(closed("/records/map/mvm_mannworks")).toBe("false");
		answer(store.gateRead, only("timer"));
		answer(entities.indexRead, ONE_TIME);
		expect(closed("/records/mvm_mannworks_adv")).toBe("false");
		expect(closed("/records/mvm_decoy_adv")).toBe("true");
	});
});
