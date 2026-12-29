import type { LiveMatchPhase } from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { ApiError } from "../errors";
import { softly } from "../lib/or-default";
import { pushQueueChange } from "../queue-push";
import type { QueuePlayer } from "./queue-model";
import type { QueueRuntime } from "./queue-runtime";

// A merc may queue while they play on a Renown server, but not in the middle
// of a wave (#208). The live reports say who is in one. The rule is here
// alone: the site shows the line that the party answer carries. It holds for
// a new queue only. A place in line, a match that was found and the way back
// to a run stay as they are when a wave starts.

/** The database drops a live match this long after its last report. */
export const LIVE_EXPIRE_MS = 600_000;

/**
 * A server that has not reported for this long says nothing about a wave: a
 * crash or a lost connection never keeps a merc out of the queue. Servers
 * report every few seconds, and the site calls the signal lost as late.
 */
export const WAVE_FRESH_MS = 30_000;

/** What this reads of a live match (routes/live.ts stores it). */
interface WaveMatch {
	_id: string;
	/** LIVE_EXPIRE_MS after the API got the report, by the API's own clock. */
	expiresAt: Date;
	phase: LiveMatchPhase;
	players: readonly { bot: boolean; steamId?: string; team?: string }[];
	steamIds: readonly string[];
}

/**
 * Which of these mercs are in a wave now. A merc on the team screen or in
 * spectator is not. For a merc two servers report, the latest report counts.
 */
export async function readInWave(
	db: Db,
	steamIds: readonly string[],
	now: number
): Promise<ReadonlySet<string>> {
	if (steamIds.length === 0) {
		return new Set();
	}
	const matches = await db
		.collection<WaveMatch>("renown_live_matches")
		.find({
			expiresAt: { $gte: new Date(now + LIVE_EXPIRE_MS - WAVE_FRESH_MS) },
			steamIds: { $in: [...steamIds] },
		})
		.toArray();
	const newestFirst = matches.sort(
		(a, b) => b.expiresAt.getTime() - a.expiresAt.getTime()
	);
	return new Set(
		steamIds.filter((steamId) => {
			const match = newestFirst.find((entry) =>
				entry.steamIds.includes(steamId)
			);
			return (
				match?.phase === "wave" &&
				match.players.some(
					(player) => player.steamId === steamId && !(player.bot || player.team)
				)
			);
		})
	);
}

/**
 * Why these mercs cannot queue now, in words for the merc `you`: who is in a
 * wave. Null when nobody is.
 */
export function waveLine(
	mercs: readonly { displayName: string; steamId: string }[],
	inWave: ReadonlySet<string>,
	you: string
): string | null {
	const playing = mercs.filter((merc) => inWave.has(merc.steamId));
	const youPlay = playing.some((merc) => merc.steamId === you);
	const names = [
		...(youPlay ? ["You"] : []),
		...playing
			.filter((merc) => merc.steamId !== you)
			.map((merc) => merc.displayName),
	];
	const last = names.pop();
	if (last === undefined) {
		return null;
	}
	const who = names.length > 0 ? `${names.join(", ")} and ${last}` : last;
	const verb = names.length > 0 || youPlay ? "are" : "is";
	return `${who} ${verb} in a wave. Queue when it ends.`;
}

/**
 * Refuses a new queue while any of these mercs is in a wave. The first one is
 * the merc who asks. A read that fails lets them queue.
 */
export const waveGate = (
	runtime: QueueRuntime,
	now: number,
	players: readonly QueuePlayer[]
) =>
	Effect.gen(function* () {
		const inWave = yield* runtime.database
			.run((db) =>
				readInWave(
					db,
					players.map((player) => player.steamId),
					now
				)
			)
			.pipe(
				softly(
					"Renown could not check for a wave before a queue",
					(): ReadonlySet<string> => new Set()
				)
			);
		const refusal = waveLine(players, inWave, players[0]?.steamId ?? "");
		if (refusal) {
			yield* Effect.logInfo(
				`Refused a queue: ${inWave.size} of ${players.length} mercs are in a wave`
			);
			return yield* Effect.fail(
				new ApiError({ message: refusal, status: 409 })
			);
		}
	});

type WaveReport = Pick<WaveMatch, "phase" | "steamIds">;

/**
 * Tells the mercs whose wave started or ended between two reports of a
 * server, so their Find a game button turns off or on at once. `after` is
 * null once the last merc left. The first report of a server tells nobody.
 */
export function pushWaveChange(
	before: WaveReport | null | undefined,
	after: WaveReport | null
): void {
	if (!before) {
		return;
	}
	const was = new Set(before.phase === "wave" ? before.steamIds : []);
	const now = new Set(after?.phase === "wave" ? after.steamIds : []);
	pushQueueChange([
		...[...was].filter((steamId) => !now.has(steamId)),
		...[...now].filter((steamId) => !was.has(steamId)),
	]);
}
