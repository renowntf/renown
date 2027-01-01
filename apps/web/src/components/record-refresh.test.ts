import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { getPortalSnapshot } from "@renown/game-data";

import type * as TabReturn from "../lib/tab-return";
import type * as Refresh from "./record-refresh";

// The merc's record on a page that stays open while they play: asked for
// again when they come back, and kept when the answer is not theirs. Made-up
// mercs only.

const GLOBALS = ["document", "fetch", "window"] as const;
const real = GLOBALS.map((name) => ({
	name,
	was: Object.getOwnPropertyDescriptor(globalThis, name),
}));
const START = Date.parse("2027-01-10T12:00:00.000Z");
const portal = getPortalSnapshot(new Date(START));
const profile = { ...portal.profile, displayName: "Example Merc" };

let refresh: typeof Refresh;
let tabReturn: typeof TabReturn;
let page: EventTarget;
let tab: EventTarget & { visibilityState: string };
let asked: string[] = [];
let answers: Record<string, () => Response> = {};

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	refresh = await import("./record-refresh");
	tabReturn = await import("../lib/tab-return");
	page = new EventTarget();
	tab = Object.assign(new EventTarget(), { visibilityState: "visible" });
	const fakes = {
		document: tab,
		fetch: (input: URL) => {
			asked.push(input.pathname);
			const answer = answers[input.pathname];
			return answer
				? Promise.resolve(answer())
				: Promise.reject(new TypeError("No network"));
		},
		window: page,
	};
	for (const name of GLOBALS) {
		Object.defineProperty(globalThis, name, {
			configurable: true,
			value: fakes[name],
			writable: true,
		});
	}
});

afterAll(() => {
	setSystemTime();
	for (const { name, was } of real) {
		if (was) {
			Object.defineProperty(globalThis, name, was);
		} else {
			Reflect.deleteProperty(globalThis, name);
		}
	}
});

beforeEach(() => {
	asked = [];
	answers = {
		"/api/renown/portal": () => Response.json(portal),
		"/api/renown/profile": () => Response.json(profile),
	};
	tab.visibilityState = "visible";
	setSystemTime(new Date(START));
});

describe("the fresh record", () => {
	test("is the merc's portal and profile", async () => {
		const record = await refresh.readRecord(true);
		expect(record?.snapshot.season.id).toBe(portal.season.id);
		expect(record?.profile?.displayName).toBe("Example Merc");
		expect(asked).toHaveLength(2);
	});

	test("a guest has no profile to ask for", async () => {
		const record = await refresh.readRecord(false);
		expect(record?.profile).toBeNull();
		expect(asked).toEqual(["/api/renown/portal"]);
	});

	test("a session that ended does not wipe the record", async () => {
		// The portal then answers as it does for a guest, all at nothing.
		answers["/api/renown/profile"] = () =>
			Response.json({ error: "Sign in" }, { status: 401 });
		expect(await refresh.readRecord(true)).toBeNull();
	});

	test("half an answer or none keeps what is there", async () => {
		answers["/api/renown/portal"] = () => Response.json({ today: "" });
		expect(await refresh.readRecord(true)).toBeNull();
		answers = {};
		expect(await refresh.readRecord(true)).toBeNull();
	});

	test("leaves the servers and leaderboards on the page", () => {
		const current = {
			...portal,
			activity: [{ serverId: "example" }] as unknown as typeof portal.activity,
			leaderboards: { ...portal.leaderboards },
		};
		const next = refresh.withFreshRecord(current, {
			profile,
			snapshot: { ...portal, activity: [], seasonContracts: [] },
		});
		expect(next.activity).toBe(current.activity);
		expect(next.leaderboards).toBe(current.leaderboards);
		expect(next.seasonContracts).toEqual([]);
		expect(next.profile.displayName).toBe("Example Merc");
	});
});

describe("when the record is asked for", () => {
	test("back in the tab, at most once a minute", () => {
		let asks = 0;
		const stop = tabReturn.askOnTabReturn(() => {
			asks += 1;
		}, 60_000);
		const comeBack = () => {
			page.dispatchEvent(new Event("focus"));
			tab.dispatchEvent(new Event("visibilitychange"));
		};
		setSystemTime(new Date(START + 10_000));
		comeBack();
		expect(asks).toBe(0);
		setSystemTime(new Date(START + 61_000));
		tab.visibilityState = "hidden";
		comeBack();
		expect(asks).toBe(0);
		tab.visibilityState = "visible";
		comeBack();
		expect(asks).toBe(1);
		setSystemTime(new Date(START + 90_000));
		comeBack();
		expect(asks).toBe(1);
		stop();
		setSystemTime(new Date(START + 600_000));
		comeBack();
		expect(asks).toBe(1);
	});

	test("once after a match, for news that comes together", async () => {
		let asks = 0;
		const listeners = new Set<() => void>();
		const listen = (listener: () => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		};
		const tell = () => {
			for (const listener of listeners) {
				listener();
			}
		};
		const stop = refresh.askAfterMatchNews(
			() => {
				asks += 1;
			},
			5,
			[listen]
		);
		tell();
		tell();
		expect(asks).toBe(0);
		await pause(20);
		expect(asks).toBe(1);
		tell();
		stop();
		await pause(20);
		expect(asks).toBe(1);
		expect(listeners.size).toBe(0);
	});

	test("just after the last day of the season", () => {
		const midnight = Date.parse("2027-01-16T00:00:00.000Z");
		expect(refresh.seasonTurnsAt("2027-01-15", START)).toBe(midnight + 3000);
		// The API still answers the old season: no asking over and over.
		expect(refresh.seasonTurnsAt("2027-01-15", midnight)).toBeNull();
		expect(refresh.seasonTurnsAt(null, START)).toBeNull();
		expect(refresh.seasonTurnsAt(undefined, START)).toBeNull();
	});
});

describe("the leaderboards and the profile of one load", () => {
	const entries = [
		{ displayName: "Example Merc", rank: 1, unit: "XP", value: 1200 },
	];
	const boards = [{ entries, scope: "career" as const }];

	test("go on the page in one change", () => {
		const shown = refresh.withBoardsAndProfile(portal, boards, profile);
		expect(shown.profile).toBe(profile);
		expect(shown.leaderboards).toEqual({
			...portal.leaderboards,
			career: entries,
		});
		expect(shown.activity).toBe(portal.activity);
	});

	test("one that did not come leaves what the page has", () => {
		const noProfile = refresh.withBoardsAndProfile(portal, boards, null);
		expect(noProfile.profile).toBe(portal.profile);
		expect(noProfile.leaderboards.career).toBe(entries);
		const noBoards = refresh.withBoardsAndProfile(portal, [], profile);
		expect(noBoards.leaderboards).toEqual(portal.leaderboards);
		expect(noBoards.profile).toBe(profile);
	});
});
