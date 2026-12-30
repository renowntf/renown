import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatch } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as ActionModule from "./live-match-action";

// While the merc is in a match, the order sheet shows the match where Find a
// game was, with one button to its live page.

let liveMatchLine: typeof ActionModule.liveMatchLine;
let LiveMatchAction: typeof ActionModule.LiveMatchAction;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ liveMatchLine, LiveMatchAction } = await import("./live-match-action"));
}, 30_000);

const openLive = () => undefined;
const NOW = Date.parse("2026-12-12T13:00:10.000Z");

function match(fields: Partial<LiveMatch>): LiveMatch {
	return {
		mapId: "mvm_decoy",
		missionTitle: "Disintegration",
		phase: "wave",
		players: [{ displayName: "Ana" }, { displayName: "Bo" }],
		serverLabel: "Renown Missions",
		updatedAt: "2026-12-12T13:00:00.000Z",
		wave: 3,
		waves: 6,
		...fields,
	} as unknown as LiveMatch;
}

describe("your match line", () => {
	test("names the wave, the setup and the end", () => {
		expect(liveMatchLine(match({}), NOW)).toBe("Wave 3 of 6");
		expect(liveMatchLine(match({ phase: "setup" }), NOW)).toBe(
			"Wave 3 of 6, getting ready"
		);
		expect(liveMatchLine(match({ phase: "lost" }), NOW)).toBe(
			"Wave 3 of 6 lost"
		);
		expect(liveMatchLine(match({ phase: "won" }), NOW)).toBe(
			"Mission complete"
		);
		expect(liveMatchLine(match({ waves: null }), NOW)).toBe("Wave 3");
	});

	test("a Gauntlet shows its wave, an Expedition says it is endless, and an old report says so", () => {
		expect(
			liveMatchLine(
				match({ mode: "expedition", playlistId: "gauntlet", waves: null }),
				NOW
			)
		).toBe("Wave 3");
		expect(
			liveMatchLine(
				match({ mode: "expedition", playlistId: "expeditions" }),
				NOW
			)
		).toBe("Endless survival");
		expect(liveMatchLine(match({}), NOW + 60_000)).toBe("Signal lost");
	});

	test("a fast or slow device clock never loses the signal (#474)", () => {
		const fast = 300_000;
		expect(liveMatchLine(match({ skewMs: -fast }), NOW + fast)).toBe(
			"Wave 3 of 6"
		);
		// A report that is really old still says so on a slow clock.
		expect(liveMatchLine(match({ skewMs: fast }), NOW + 60_000 - fast)).toBe(
			"Signal lost"
		);
	});

	test("a merc still joining sees where they stand, not the wave", () => {
		const you = (fields: object) =>
			match({
				players: [
					{ classId: null, displayName: "You", isYou: true, ...fields },
				],
			} as Partial<LiveMatch>);
		expect(liveMatchLine(you({ team: "none" }), NOW)).toBe("Choosing a team");
		expect(liveMatchLine(you({ team: "spectator" }), NOW)).toBe("Spectating");
		expect(liveMatchLine(you({ team: "merc" }), NOW)).toBe("Choosing a class");
		expect(liveMatchLine(you({ classId: "medic", team: "merc" }), NOW)).toBe(
			"Wave 3 of 6"
		);
		expect(liveMatchLine(you({ team: "none" }), NOW + 60_000)).toBe(
			"Signal lost"
		);
	});
});

describe("your match", () => {
	test("names the mission and its map, and leads to the live page", () => {
		const html = renderToStaticMarkup(
			<LiveMatchAction match={match({})} now={NOW} onOpenLive={openLive} />
		);
		expect(html).toContain("Your match");
		expect(html).toContain("Disintegration on Decoy");
		expect(html).toContain("Live match");
		expect(html).toContain("2 mercs deployed");
		expect(html).not.toContain("Find a game");
	});

	test("the bots that fill the team are not deployed mercs", () => {
		const html = renderToStaticMarkup(
			<LiveMatchAction
				match={match({
					players: [
						{ classId: "soldier", displayName: "You", isYou: true },
						{ bot: true, classId: "medic", displayName: "Bot One" },
						{ bot: true, classId: "scout", displayName: "Bot Two" },
					],
				} as Partial<LiveMatch>)}
				now={NOW}
				onOpenLive={openLive}
			/>
		);
		expect(html).toContain("1 merc deployed");
	});

	test("a match with only a merc on the team screen says no one is deployed", () => {
		const html = renderToStaticMarkup(
			<LiveMatchAction
				match={match({
					players: [
						{ classId: null, displayName: "You", isYou: true, team: "none" },
					],
				} as Partial<LiveMatch>)}
				now={NOW}
				onOpenLive={openLive}
			/>
		);
		expect(html).toContain("Choosing a team");
		expect(html).toContain("No mercs deployed yet");
	});
});
