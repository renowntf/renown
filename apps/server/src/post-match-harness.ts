import { expect, setSystemTime } from "bun:test";
import type { PostMatchState } from "@renown/game-data";

import {
	database,
	heartbeat,
	type Merc,
	mercs,
	request,
	send,
	signIn,
	syncToken,
} from "./party-test-harness";

// Post-match route tests (post-match-routes, post-match-lobby-routes): the
// party harness's app with the post-match routes, a run that ends through
// the game server's own route, and the clock moved by hand. Example data
// only: the mercs, servers and runs are made up.

export const SERVER_ID = "teufort-01";

/** Each merc's Renown account, with the name the queue shows. */
export function seedUsers(): void {
	database.seed(
		"user",
		mercs.map((merc) => ({ _id: merc.id, name: merc.name }))
	);
	database.seed("renown_server_heartbeats", [heartbeat({ players: 0 })]);
}

/** Moves the clock on. */
export function advance(ms: number): void {
	setSystemTime(new Date(Date.now() + ms));
}

/**
 * The game server opens a merc's end screen: the run ended for them. The
 * same call the plugin makes (end_screen.inc), with the sync token.
 */
export async function runEnds(
	merc: Merc,
	runId: string,
	playlistId: string | null = "missions"
): Promise<void> {
	if (playlistId) {
		database.seed("renown_run_sessions", [
			{
				playlistId,
				runId,
				serverId: SERVER_ID,
				steamId: merc.steamId,
				syncedAt: new Date(),
			},
		]);
	}
	const response = await request("/api/renown/motd-ticket", {
		body: JSON.stringify({
			purpose: "match",
			runId,
			serverId: SERVER_ID,
			steamId: merc.steamId,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(201);
}

/** The signed-in merc's post-match state. */
export async function look(merc: Merc): Promise<PostMatchState> {
	signIn(merc);
	const response = await request("/api/renown/post-match");
	expect(response.status).toBe(200);
	return (await response.json()) as PostMatchState;
}

/** One post-match action as `merc`, with its status and answer. */
export async function act(
	merc: Merc,
	name: string,
	body: unknown = {}
): Promise<{
	data: PostMatchState & { code?: string; error?: string };
	status: number;
}> {
	signIn(merc);
	const response = await send(`/api/renown/post-match/${name}`, "POST", body);
	return {
		data: (await response.json()) as PostMatchState & {
			code?: string;
			error?: string;
		},
		status: response.status,
	};
}

/** Turns a merc's auto-queue on or off. */
export async function setAutoQueue(merc: Merc, on: boolean): Promise<void> {
	const { status } = await act(merc, "auto-queue", { on });
	expect(status).toBe(200);
}

/** The merc's queue ticket as stored, or null. */
export function ticketOf(merc: Merc): Record<string, unknown> | null {
	return (
		database
			.documents("renown_queue_tickets")
			.find((ticket) => ticket._id === merc.steamId) ?? null
	);
}

/** A game server synced the merc just now: they are still in TF2. */
export function onGameServer(...players: Merc[]): void {
	database.seed(
		"renown_server_progress",
		players.map((merc) => ({
			serverId: SERVER_ID,
			steamId: merc.steamId,
			syncedAt: new Date(),
		}))
	);
}
