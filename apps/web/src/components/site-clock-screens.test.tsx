import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import {
	type ChatMe,
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
	DEFAULT_TUNABLES,
	getPlaylistStates,
	type PortalSnapshot,
} from "@renown/game-data";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { boardRows } from "./board-view";
import type * as ChatComposerModule from "./chat/chat-composer";
import type * as GoalCardModule from "./community/community-goal-card";
import type * as PlaylistDataModule from "./playlist-data";
import type * as BirthdayFileModule from "./portal/birthday-view-file";
import type * as DailyDutyModule from "./portal/daily-duty";
import type * as LoadoutRulesModule from "./portal/loadout-rules";
import type * as MissionCardModule from "./portal/mission-board-card";
import type * as PostMatchModule from "./portal/post-match-parts";
import type * as UseNowModule from "./portal/use-now";
import { askSiteTime } from "./site-clock";

// The screens that show an end time or an age of the API, on a device whose
// clock runs 12 minutes fast: they all read as on a clock that is right.
// Example data only.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const FAST = 12 * MINUTE;

const TAGS = /<[^>]*>/g;
const BURNS = /--pmq-fuse:(\d+)ms/;

let birthday: typeof BirthdayFileModule;
let chat: typeof ChatComposerModule;
let duty: typeof DailyDutyModule;
let goals: typeof GoalCardModule;
let loadout: typeof LoadoutRulesModule;
let mission: typeof MissionCardModule;
let playlists: typeof PlaylistDataModule;
let postMatch: typeof PostMatchModule;
let useNow: typeof UseNowModule.useNow;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	birthday = await import("./portal/birthday-view-file");
	chat = await import("./chat/chat-composer");
	duty = await import("./portal/daily-duty");
	goals = await import("./community/community-goal-card");
	loadout = await import("./portal/loadout-rules");
	mission = await import("./portal/mission-board-card");
	playlists = await import("./playlist-data");
	postMatch = await import("./portal/post-match-parts");
	({ useNow } = await import("./portal/use-now"));
}, 30_000);

afterEach(() => {
	askSiteTime()(new Date().toISOString());
});

/** An answer of the API came: the device is FAST ahead of it. */
function fastDevice() {
	askSiteTime()(new Date(Date.now() - FAST).toISOString());
}

/** A time of the API, `ms` from its now. */
function at(ms: number): string {
	return new Date(Date.now() - FAST + ms).toISOString();
}

/** What is written on the screen, the tags taken out. */
function words(node: ReactNode): string {
	return renderToStaticMarkup(node).replaceAll(TAGS, "");
}

describe("with a device clock that runs fast", () => {
	test("a chat mute holds until its end", () => {
		fastDevice();
		const me = {
			canPost: true,
			handle: "Example Merc 1",
			moderator: false,
			mute: { by: "Example Mod 1", reason: "Example", until: at(9.5 * MINUTE) },
			passEmotes: [],
			steamId: "76561198000000001",
		} as unknown as ChatMe;
		expect(
			words(<chat.ChatComposer me={me} ready replyTo={null} room="global" />)
		).toContain("Muted for 10 min");
	});

	test("double XP from daily duty keeps its last hours", () => {
		fastDevice();
		expect(
			words(
				<duty.DailyDutyCard
					busy={false}
					duty={{
						best: 1,
						boostUntil: at(HOUR + 5 * MINUTE),
						rerolls: 0,
						slips: 0,
						streak: 1,
						today: true,
						todayBy: null,
						total: 1,
					}}
					name="#1"
					onReport={() => Promise.resolve(true)}
					values={DEFAULT_TUNABLES}
				/>
			)
		).toContain("2 h left");
	});

	test("a birthday stays locked until the API unlocks it", () => {
		fastDevice();
		expect(
			words(
				<birthday.BirthdayFile
					busy={false}
					onSave={() => Promise.resolve(true)}
					status={
						{
							birthday: { day: 14, month: 3 },
							changeableAt: at(5 * MINUTE),
							show: true,
						} as Parameters<typeof birthday.BirthdayFile>[0]["status"]
					}
				/>
			)
		).toContain("You can change the date again on");
	});

	test("a loadout read just now says so", () => {
		fastDevice();
		expect(loadout.agoText(at(0))).toBe("just now");
	});

	test("the fuse of the next match burns its whole time", () => {
		fastDevice();
		const html = renderToStaticMarkup(<postMatch.Fuse endsAt={at(45_000)} />);
		const burns = Number(BURNS.exec(html)?.[1]);
		expect(burns).toBeGreaterThan(40_000);
	});

	test("the clock of trades and contracts is the API's", () => {
		fastDevice();
		let now = 0;
		function Probe() {
			now = useNow(MINUTE);
			return null;
		}
		renderToStaticMarkup(<Probe />);
		expect(Math.abs(now - Date.parse(at(0)))).toBeLessThan(1000);
	});
});

describe("the missions and the community fight on that device", () => {
	const STATES = getPlaylistStates(new Date("2026-12-09T08:00:00.000Z"));

	test("the missions change when the API changes them", () => {
		fastDevice();
		const [state] = STATES;
		// Five minutes before the end by the API, seven after it by the device.
		const device = Date.parse(state?.current.endsAt ?? "") - 5 * MINUTE + FAST;
		const shown: (string | undefined)[] = [];
		function Probe() {
			const [first] = playlists.usePlaylists(
				{ playlists: STATES } as unknown as PortalSnapshot,
				device
			);
			shown.push(first?.current.endsAt);
			return null;
		}
		renderToStaticMarkup(<Probe />);
		expect(shown).toEqual([state?.current.endsAt]);
	});

	test("a mission's countdown runs to the API's end", () => {
		fastDevice();
		const [row] = boardRows(STATES, [], new Set());
		if (!row) {
			throw new Error("The example day has no missions");
		}
		expect(
			words(
				<playlists.ServerNow
					value={Date.parse(row.endsAt) - 5 * MINUTE + FAST + 500}
				>
					<mission.Card
						chosen={false}
						clock
						flat
						onChoose={() => undefined}
						picks={null}
						row={row}
					/>
				</playlists.ServerNow>
			)
		).toContain("0:04:5");
	});

	test("the goal card stays to the end of the fight", () => {
		fastDevice();
		const day = Date.parse("2026-12-09T12:00:00Z");
		const { season } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, day);
		const device = Date.parse(season.endsAt) - 5 * MINUTE + FAST;
		expect(
			words(
				<playlists.ServerNow value={device}>
					<goals.CommunityGoalCard
						feed={{
							goals: [
								{
									contributors: 5,
									definition: season,
									me: null,
									state: computeCommunityGoal(season, [], day),
									top: [],
								},
							],
							load: "live",
						}}
						place="strip"
					/>
				</playlists.ServerNow>
			)
		).toContain(season.boss.name);
	});
});
