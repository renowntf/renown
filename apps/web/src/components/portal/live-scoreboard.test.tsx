import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as SquadRules from "./live-board-rules";
import type * as SquadModule from "./live-board-squad";
import type * as BoardModule from "./live-scoreboard";
import type * as RulesModule from "./live-scoreboard-rules";

// The live match's full scoreboard: every merc on RED with what the game
// server reports, and no column it never sent.

let bestStats: typeof SquadRules.bestStats;
let LiveSquad: typeof SquadModule.LiveSquad;
let ScoreboardButton: typeof BoardModule.ScoreboardButton;
let ScoreboardTable: typeof BoardModule.ScoreboardTable;
let rules: typeof RulesModule;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ ScoreboardButton, ScoreboardTable } = await import("./live-scoreboard"));
	({ bestStats } = await import("./live-board-rules"));
	({ LiveSquad } = await import("./live-board-squad"));
	rules = await import("./live-scoreboard-rules");
}, 30_000);

function merc(
	id: string,
	name: string,
	more: Partial<LiveMatchPlayer> = {}
): LiveMatchPlayer {
	return {
		alive: true,
		avatarUrl: null,
		classId: "soldier",
		credits: 400,
		damage: 1000,
		displayName: name,
		healing: 0,
		id,
		isYou: false,
		ping: null,
		seasonLevel: null,
		support: 0,
		tankDamage: 0,
		...more,
	};
}

function matchOf(players: LiveMatchPlayer[]): LiveMatch {
	return {
		mapId: "mvm_decoy",
		missionTitle: "Disintegration",
		players,
		serverId: "ab12",
		wave: 3,
		waves: 7,
	} as unknown as LiveMatch;
}

const FULL = [
	merc("3", "Ana", {
		assists: 2,
		bot: false,
		damage: 900,
		deaths: 1,
		isYou: true,
		kills: 14,
		ping: 48,
		score: 30,
	}),
	merc("4", "Bo", {
		assists: 9,
		avatarUrl: "https://avatars.steamstatic.com/bo_full.jpg",
		classId: "medic",
		damage: 120,
		deaths: 0,
		healing: 41_300,
		kills: 1,
		ping: 112,
		score: 55,
	}),
	merc("5", "Engie Bot", {
		alive: false,
		assists: 0,
		bot: true,
		classId: "engineer",
		damage: 5000,
		deaths: 3,
		kills: 6,
		ping: null,
		score: 12,
	}),
];

describe("the squad beside the map", () => {
	const squad = (players: LiveMatchPlayer[]) =>
		renderToStaticMarkup(
			<LiveSquad
				address={null}
				best={bestStats(players)}
				match={{ ...matchOf(players), maxPlayers: 6 }}
				players={players}
			/>
		);

	test("a bot is no merc and takes no merc's place", () => {
		const html = squad(FULL);
		expect(html).toContain("2 mercs, 1 bot");
		expect(html).toContain("Room for 4 more mercs");
	});

	test("without bots it says only the mercs", () => {
		const html = squad([merc("3", "Ana")]);
		expect(html).toContain("1 merc<");
		expect(html).toContain("Room for 5 more mercs");
	});
});

describe("the live scoreboard", () => {
	test("a server before the full board shows only the columns it sends", () => {
		const keys = rules
			.scoreColumns([merc("3", "Ana"), merc("4", "Bo")])
			.map((column) => column.key);
		expect(keys).toEqual([
			"damage",
			"tankDamage",
			"healing",
			"support",
			"credits",
		]);
		expect(rules.scoreColumns(FULL).map((column) => column.key)).toEqual(
			rules.SCORE_COLUMNS.map((column) => column.key)
		);
	});

	test("mercs are ranked by Score, a bot's ping says Bot", () => {
		const order = rules.scorePlayers(matchOf(FULL));
		expect(order.map((player) => player.id)).toEqual(["4", "3", "5"]);
		expect(rules.scoreCell(FULL[2] as LiveMatchPlayer, "ping").full).toBe(
			"Bot"
		);
		expect(rules.scoreCell(FULL[1] as LiveMatchPlayer, "ping").full).toBe(
			"112 ms"
		);
		expect(rules.scoreCell(merc("6", "Cy"), "kills").full).toBe("–");
		expect(rules.scoreCell(FULL[1] as LiveMatchPlayer, "healing").short).toBe(
			"41.3K"
		);
		expect(rules.scoreStage(matchOf(FULL))).toBe("Wave 3 of 7");
	});

	test("the table has a row per merc with their numbers", () => {
		const html = renderToStaticMarkup(
			<ScoreboardTable match={matchOf(FULL)} />
		);
		expect(html.match(/class="lsb-row/g)).toHaveLength(3);
		for (const label of ["Score", "Kills", "Assists", "Deaths", "Ping"]) {
			expect(html).toContain(`>${label}</th>`);
		}
		expect(html).toContain("bo_full.jpg");
		expect(html).toContain("You");
		expect(html).toContain("Bot · Down");
		expect(html).toContain("48 ms");
	});

	test("the button opens a dialog, and nothing shows with nobody on", () => {
		const html = renderToStaticMarkup(
			<ScoreboardButton match={matchOf(FULL)} />
		);
		expect(html).toContain('data-testid="live-scoreboard-open"');
		expect(html).toContain("<dialog");
		expect(html).toContain("Disintegration · Wave 3 of 7 · 2 mercs, 1 bot");
		expect(renderToStaticMarkup(<ScoreboardButton match={matchOf([])} />)).toBe(
			""
		);
	});
});
