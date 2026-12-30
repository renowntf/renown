import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import {
	newPlayerMission,
	newPlayerMissionSquad,
	type OwnPlayerMission,
	PLAYER_MISSION_TANK,
	type PlayerMission,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as DraftModule from "./mission-draft";
import type * as CardModule from "./squad-card";
import type * as HomeModule from "./workshop-home";

// The list of missions with what only this tab has so far, and a squad's
// card as it is drawn. Example data only.

let drafts: typeof DraftModule;
let card: typeof CardModule;
let home: typeof HomeModule;

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
const storage = new Map<string, string>();

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	drafts = await import("./mission-draft");
	card = await import("./squad-card");
	home = await import("./workshop-home");
}, 30_000);

const nothing = () => undefined;
const called = (title: string): PlayerMission => ({
	...newPlayerMission(),
	title,
});
const own = (
	id: string,
	title: string,
	revision: number
): OwnPlayerMission => ({
	id,
	mission: called(title),
	revision,
	shared: null,
	takenDown: null,
	updatedAt: "2026-12-01T12:00:00.000Z",
});

describe("the list of missions", () => {
	beforeEach(() => {
		storage.clear();
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: {
				sessionStorage: {
					getItem: (key: string) => storage.get(key) ?? null,
					key: (at: number) => [...storage.keys()][at] ?? null,
					get length() {
						return storage.size;
					},
					removeItem: (key: string) => storage.delete(key),
					setItem: (key: string, value: string) => storage.set(key, value),
				},
			},
		});
	});

	afterAll(() => {
		if (before) {
			Object.defineProperty(globalThis, "window", before);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	const keep = (user: string, id: string, title: string, revision: number) =>
		drafts
			.draftKeeper(id, user)
			.keep({ mission: called(title), revision, sent: [] });

	test("has a new mission that never got to the API, and newer work", () => {
		const stored = [own("first", "First", 3), own("second", "Second", 1)];
		storage.set("something-else:one", "kept by another form");
		keep("one", "offline", "Made offline", 0);
		keep("one", "second", "Second, newer", 1);
		// Not to go on from: changed since, deleted, or somebody else's.
		keep("one", "first", "First, too old", 2);
		keep("one", "deleted", "Deleted", 4);
		keep("two", "theirs", "Of another account", 0);
		const rows = home.missionRows(
			stored,
			drafts.unsavedMissions("one", stored)
		);
		expect(
			rows.map(({ id, mission, state }) => [id, mission.title, state])
		).toEqual([
			["offline", "Made offline", "Not saved yet"],
			["first", "First", "Draft"],
			["second", "Second, newer", "Not saved yet"],
		]);
		expect(drafts.unsavedMissions(null, stored)).toEqual([]);
	});
});

test("a squad of Tanks says how many are on the map at once", () => {
	const html = renderToStaticMarkup(
		<card.SquadCard
			first
			full={false}
			last
			map="mvm_decoy"
			number={1}
			onChange={nothing}
			onCopy={nothing}
			onMove={nothing}
			onRemove={nothing}
			onSwap={nothing}
			squad={{ ...newPlayerMissionSquad(PLAYER_MISSION_TANK), count: 2 }}
		/>
	);
	expect(html).toContain("Between Tanks, seconds");
	expect(html).toMatch(/On the map at once<\/span><input[^>]*max="4"/);
});
