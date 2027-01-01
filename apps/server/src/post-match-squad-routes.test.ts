import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { MEMBER_GONE_MS } from "./party-rules";
import {
	database,
	heartbeat,
	type Merc,
	mercs,
	resetPartyTest,
	restorePartyTest,
	signIn,
	status,
} from "./party-test-harness";
import {
	act,
	advance,
	look,
	onGameServer,
	runEnds,
	SERVER_ID,
	seedUsers,
	ticketOf,
} from "./post-match-harness";
import { GROUP_GATHER_MS } from "./post-match-lobby";

// The squad survives "Continue with this lobby" (#221): from the end screen
// TF2 shows while everyone is still on the run's server, through the next
// run there, to the next lobby. Example data only.

const [ada, bo, cy, dee] = mercs as [Merc, Merc, Merc, Merc];

beforeEach(() => {
	resetPartyTest();
	seedUsers();
});
afterAll(restorePartyTest);

/** The run's rows of these mercs, last synced `ago` ms ago. */
function playedRun(runId: string, ago: number, ...players: Merc[]): void {
	database.seed(
		"renown_run_sessions",
		players.map((merc) => ({
			playlistId: "missions",
			runId,
			serverId: SERVER_ID,
			steamId: merc.steamId,
			syncedAt: new Date(Date.now() - ago),
		}))
	);
}

/** Each of them readies, the last one once the group gathered. */
async function allReady(...players: Merc[]) {
	for (const merc of players.slice(0, -1)) {
		expect((await act(merc, "ready")).status).toBe(200);
		advance(100);
	}
	advance(GROUP_GATHER_MS);
	return await act(players.at(-1) as Merc, "ready");
}

/** The Steam IDs of the merc's party, or none. */
async function partyOf(merc: Merc): Promise<string[]> {
	signIn(merc);
	return ((await status()).party?.members ?? [])
		.map((member) => member.steamId)
		.sort();
}

const steamIds = (...players: Merc[]) =>
	players.map((merc) => merc.steamId).sort();

describe("The squad after Continue with this lobby", () => {
	test("ready on the server: one party, not queued, still one after the next run", async () => {
		const squad = [ada, bo, cy];
		onGameServer(...squad);
		playedRun("run-1", 0, ...squad);
		for (const merc of squad) {
			await runEnds(merc, "run-1", null);
		}
		const last = await allReady(...squad);
		expect(last.data.rematch).toMatchObject({
			outcome: "You are one party of 3 now and play on here",
			state: "formed",
		});
		// A search could seat them on another server.
		for (const merc of squad) {
			expect(ticketOf(merc)).toBeNull();
		}
		expect(await partyOf(ada)).toEqual(steamIds(...squad));

		// Eight minutes of the next run: TF2 closed the end screen, so no site
		// asks for the party, and only the game server has them.
		for (let minute = 0; minute < 8; minute += 1) {
			advance(60_000);
			onGameServer(...squad);
		}
		expect(await partyOf(bo)).toEqual(steamIds(...squad));

		// Gone from the site and the server, a member drops out as before.
		advance(MEMBER_GONE_MS + 1000);
		expect(await partyOf(bo)).toEqual(steamIds(bo));
	});

	test("a merc without an end screen is in the lobby with the squad", async () => {
		// Bo turned off HTML MOTD in TF2 and Cy's ticket failed; Dee left.
		onGameServer(ada, bo, cy);
		playedRun("run-1", 0, ada, bo, cy, dee);
		await runEnds(ada, "run-1", null);
		for (const merc of [ada, bo, cy]) {
			expect((await look(merc)).rematch).toMatchObject({
				state: "open",
				total: 3,
			});
		}
		expect((await look(dee)).rematch).toBeNull();
		await allReady(ada, bo, cy);
		expect(await partyOf(cy)).toEqual(steamIds(ada, bo, cy));
	});

	test("an end screen of an older run brings nobody else in", async () => {
		onGameServer(ada, bo);
		playedRun("run-1", 600_000, ada, bo);
		await runEnds(ada, "run-1", null);
		expect((await look(bo)).run).toBeNull();
	});

	test("a ready merc who left joins the party of those on the server, unqueued", async () => {
		onGameServer(ada, bo);
		playedRun("run-1", 0, ada, bo, cy);
		database.seed("renown_server_heartbeats", [
			heartbeat({
				crewHeld: [cy.steamId],
				crewHeldUntil: new Date(Date.now() + 300_000),
			}),
		]);
		for (const merc of [ada, bo, cy]) {
			await runEnds(merc, "run-1", null);
		}
		const last = await allReady(ada, bo, cy);
		expect(last.data.rematch?.outcome).toBe(
			"You are one party of 3 now. Rejoin the others on the server."
		);
		expect(last.data.queued).toBe(false);
		expect(await partyOf(cy)).toEqual(steamIds(ada, bo, cy));
		expect((await look(ada)).rematch?.outcome).toBe(
			"You are one party of 3 now and play on here"
		);
	});

	test("a Raid squad, each with a run of their own, shares one lobby", async () => {
		onGameServer(ada, bo, cy, dee);
		const started = (minutes: number, map = "pl_upward") =>
			`${map}-s${Math.floor(Date.now() / 1000) - minutes * 60}`;
		const runs = [
			[ada, started(15)],
			[bo, started(13)],
			[cy, started(9)],
			// On this server before the map changed.
			[dee, started(20, "pl_badwater")],
		] as const;
		database.seed(
			"renown_run_sessions",
			runs.map(([merc, runId]) => ({
				playlistId: "raid",
				runId,
				serverId: SERVER_ID,
				steamId: merc.steamId,
				syncedAt: new Date(),
			}))
		);
		// Cy has no end screen (HTML MOTD off) and comes in with the others.
		await runEnds(ada, runs[0][1], null);
		await runEnds(bo, runs[1][1], null);
		for (const [merc, runId] of runs.slice(0, 3)) {
			const state = await look(merc);
			expect(state.rematch).toMatchObject({ state: "open", total: 3 });
			// The site matches its end screen by the merc's own run.
			expect(state.run).toMatchObject({ playlistId: "raid", runId });
		}
		expect((await look(dee)).rematch).toBeNull();
		await allReady(ada, bo, cy);
		expect(await partyOf(cy)).toEqual(steamIds(ada, bo, cy));
	});
});
