import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RadarModule from "./live-board-radar";
import type * as WavesModule from "./live-board-waves";
import type * as ReadyModule from "./live-ready";

// Between waves the board shows who is ready and the countdown to the next
// wave, and the team panel stands beside the map before any position comes.
// What the game server did not say is left out, never guessed.

let ready: typeof ReadyModule;
let WaveTrack: typeof WavesModule.WaveTrack;
let RadarBoard: typeof RadarModule.RadarBoard;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	ready = await import("./live-ready");
	({ WaveTrack } = await import("./live-board-waves"));
	({ RadarBoard } = await import("./live-board-radar"));
}, 30_000);

const NOW = Date.parse("2026-12-15T10:00:00.000Z");

function merc(
	displayName: string,
	fields: Partial<LiveMatchPlayer> = {}
): LiveMatchPlayer {
	return {
		alive: true,
		avatarUrl: null,
		classId: "soldier",
		credits: 0,
		damage: 0,
		displayName,
		healing: 0,
		id: displayName,
		isYou: false,
		seasonLevel: null,
		support: 0,
		tankDamage: 0,
		...fields,
	};
}

function setup(
	players: LiveMatchPlayer[],
	fields: Partial<LiveMatch> = {}
): LiveMatch {
	return {
		mapId: "mvm_coaltown",
		phase: "setup",
		players,
		robotsLeft: null,
		robotsTotal: null,
		serverId: "ab12",
		wave: 3,
		waveStars: [3, 2],
		waves: 6,
		...fields,
	} as unknown as LiveMatch;
}

describe("who is ready", () => {
	test("counts the mercs who can ready up, and names who is not", () => {
		const squad = ready.readyUp(
			setup([
				merc("Ana", { ready: true }),
				merc("Bo", { ready: false }),
				merc("Cy", { ready: false, team: "spectator" }),
				merc("Bot", { bot: true, ready: false }),
				merc("Di"),
			])
		);
		expect(squad).toEqual({ ready: 1, total: 2, waiting: ["Bo"] });
	});

	test("says nothing while a wave runs or for an older game server", () => {
		const mercs = [merc("Ana", { ready: true })];
		expect(ready.readyUp(setup(mercs, { phase: "wave" }))).toBeNull();
		expect(ready.readyUp(setup([merc("Ana")]))).toBeNull();
	});

	test("the line names two and counts the rest", () => {
		const line = (...waiting: string[]) => ready.waitingLine({ waiting });
		expect(line()).toBe("Everyone is ready");
		expect(line("Ana")).toBe("Waiting for Ana");
		expect(line("Ana", "Bo")).toBe("Waiting for Ana and Bo");
		expect(line("Ana", "Bo", "Cy", "Di")).toBe(
			"Waiting for Ana, Bo and 2 more"
		);
	});
});

describe("the countdown", () => {
	test("runs only between waves and only until the wave starts", () => {
		const waveStartsAt = new Date(NOW + 7400).toISOString();
		expect(ready.waveCountdown({ phase: "setup", waveStartsAt }, NOW)).toBe(8);
		expect(
			ready.waveCountdown({ phase: "setup", waveStartsAt }, NOW + 8000)
		).toBeNull();
		expect(
			ready.waveCountdown({ phase: "wave", waveStartsAt }, NOW)
		).toBeNull();
		expect(ready.waveCountdown({ phase: "setup" }, NOW)).toBeNull();
	});
});

describe("the board between waves", () => {
	const squad = [merc("Ana", { ready: true }), merc("Bo", { ready: false })];

	test("shows the countdown, the count and who the squad waits for", () => {
		const html = renderToStaticMarkup(
			<WaveTrack
				match={setup(squad, {
					waveStartsAt: new Date(NOW + 8000).toISOString(),
				})}
				now={NOW}
			/>
		);
		expect(html).toContain("Next wave in");
		expect(html).toContain("0:08");
		expect(html).toContain("1 of 2");
		expect(html).toContain("Waiting for Bo");
		expect(html).not.toContain("Between waves");
	});

	test("says only Between waves when the server says no more", () => {
		const html = renderToStaticMarkup(
			<WaveTrack match={setup([merc("Ana")])} now={NOW} />
		);
		expect(html).toContain("Between waves");
		expect(html).not.toContain("Next wave in");
	});

	test("an old report drops the wait, so a stale countdown never shows", () => {
		const html = renderToStaticMarkup(
			<WaveTrack lost match={setup(squad)} now={NOW} />
		);
		expect(html).not.toContain("live-next-wave");
	});

	test("the team stands beside the map before any position comes", () => {
		const html = renderToStaticMarkup(
			<RadarBoard
				match={setup([
					...squad,
					merc("Cy", { alive: false, classId: null, team: "none" }),
				])}
				radar={null}
			/>
		);
		expect(html.match(/data-testid="team-row"/g)?.length).toBe(3);
		expect(html).toContain('class="is-ready">Ready<');
		expect(html).toContain('class="is-waiting">Not ready<');
		expect(html).toContain("Choosing a team");
		// Nobody on the map yet: no row pretends to open a card.
		expect(html).not.toContain('data-testid="radar-key-row"');
	});
});
