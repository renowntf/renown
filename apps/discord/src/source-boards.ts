import {
	type BoardKindId,
	type PlaylistState,
	RECORDS_GATE_PATH,
} from "@renown/game-data";

import type { BoardId } from "./commands";
import type { BoardAnswer, BoardQuery, BoardRow, LiveServer } from "./data";
import { boardTitle } from "./embeds";
import { type ApiReader, count, isRecord, text } from "./source-read";

// The public reads of the bot's real data: boards, live servers and the
// playlists, asked of the API's own public routes (no session), so the bot
// shows exactly what renown.tf shows anyone, filters and privacy included.
// Every board sits behind the site's data gate (board-kinds.ts): a kind with
// no rows is not read at all, so its boards answer with no rows and the
// handler does not offer them.

export type { ApiReader } from "./source-read";

export const NO_SUCH_BOARD =
	"Renown has no such board. Check the class, weapon, mission or map.";

/** The data kind (game-data board-kinds.ts) each board is made of. */
export const BOARD_KIND: Readonly<Record<BoardId, BoardKindId>> = {
	career: "leaderboards",
	class: "levels",
	classes: "levels",
	clear: "timer",
	map: "leaderboards",
	mission: "leaderboards",
	quartermaster: "weapons",
	season: "leaderboards",
	wave: "leaderboards",
	weapon: "weapons",
};

function countryOf(value: unknown): string | null {
	return typeof value === "string" && /^[A-Z]{2}$/.test(value) ? value : null;
}

/** The gate's answer for one kind; null when it could not be read. */
async function kindOpen(
	api: ApiReader,
	kind: BoardKindId
): Promise<boolean | null> {
	const answer = await api(RECORDS_GATE_PATH);
	if (
		answer.status !== 200 ||
		!isRecord(answer.body) ||
		!isRecord(answer.body.kinds)
	) {
		return null;
	}
	return answer.body.kinds[kind] === true;
}

/** The address of a board on the API, with its filters. */
export function boardPath(query: BoardQuery): string {
	const params = new URLSearchParams();
	if (query.board === "clear") {
		params.set("missionId", query.missionId ?? "");
		params.set("track", "mission");
		params.set("limit", "10");
	} else {
		params.set("scope", query.board);
		if (query.mapId) {
			params.set("map", query.mapId);
		}
		if (query.classId) {
			params.set("class", query.classId);
		}
		if (query.weaponId) {
			params.set("weapon", query.weaponId);
		}
	}
	if (query.country) {
		params.set("country", query.country);
	}
	const base =
		query.board === "clear"
			? "/api/renown/timer/board"
			: "/api/renown/leaderboards";
	return `${base}?${params.toString()}`;
}

function leaderboardRow(entry: Record<string, unknown>): BoardRow | null {
	const displayName = text(entry.displayName);
	const unit = text(entry.unit);
	if (!(displayName && unit)) {
		return null;
	}
	const strange = text(entry.strange);
	const mastery = count(entry.masteryRank);
	const note = strange ?? (mastery > 0 ? `Mastery ${mastery}` : undefined);
	return {
		classId: text(entry.classId) ?? null,
		country: countryOf(entry.country),
		displayName,
		place: count(entry.rank),
		...(text(entry.steamId) ? { steamId: text(entry.steamId) } : {}),
		unit,
		value: count(entry.value),
		...(note ? { note } : {}),
	};
}

function timerRow(row: Record<string, unknown>): BoardRow | null {
	const squad = Array.isArray(row.squad) ? row.squad.filter(isRecord) : [];
	const names = squad.flatMap((member) => {
		const name = text(member.displayName);
		return name ? [name] : [];
	});
	if (names.length === 0) {
		return null;
	}
	const shown = names.slice(0, 3).join(", ");
	return {
		displayName: names.length > 3 ? `${shown} +${names.length - 3}` : shown,
		note: names.length === 1 ? "solo" : `${names.length} mercs`,
		place: count(row.place),
		unit: "ms",
		value: count(row.timeMs),
	};
}

/** Any board, behind the data gate, worldwide or of one country. */
export async function readBoard(
	api: ApiReader,
	query: BoardQuery
): Promise<BoardAnswer> {
	const title = boardTitle(query);
	const open = await kindOpen(api, BOARD_KIND[query.board]);
	if (open === null) {
		return { kind: "unavailable" };
	}
	if (!open) {
		return { kind: "ok", rows: [], title };
	}
	const answer = await api(boardPath(query));
	if (answer.status === 400 || answer.status === 404) {
		return { kind: "closed", reason: NO_SUCH_BOARD };
	}
	if (answer.status !== 200 || !isRecord(answer.body)) {
		return { kind: "unavailable" };
	}
	const raw =
		(query.board === "clear" ? answer.body.rows : answer.body.entries) ?? [];
	if (!Array.isArray(raw)) {
		return { kind: "unavailable" };
	}
	const entries = raw.filter(isRecord);
	// Every board entry carries its merc's country (null when hidden). One
	// without the field is an answer this bot does not know: never pass the
	// worldwide board off as one country's.
	if (
		query.country &&
		query.board !== "clear" &&
		!entries.every((entry) => "country" in entry)
	) {
		return { kind: "unavailable" };
	}
	const rows = entries
		.map((entry) =>
			query.board === "clear" ? timerRow(entry) : leaderboardRow(entry)
		)
		.filter((row): row is BoardRow => row !== null)
		// A squad's run has no one country: the API's filter is trusted there.
		.filter(
			(row) =>
				!query.country ||
				query.board === "clear" ||
				row.country === query.country
		)
		.slice(0, 10);
	return { kind: "ok", rows, title };
}

/** The live board: public server list, with the wave from live matches. */
export async function readLive(
	api: ApiReader,
	waves: ReadonlyMap<string, number>
): Promise<LiveServer[] | null> {
	const answer = await api("/api/renown/activity");
	if (
		answer.status !== 200 ||
		!isRecord(answer.body) ||
		!Array.isArray(answer.body.servers)
	) {
		return null;
	}
	return answer.body.servers
		.filter(isRecord)
		.flatMap((server): LiveServer[] => {
			const id = text(server.id);
			const mode = server.mode;
			if (
				!(id && (mode === "rift" || mode === "expedition" || mode === "aot"))
			) {
				return [];
			}
			const status = server.status;
			return [
				{
					connectAddress: text(server.connectAddress) ?? null,
					id,
					label: text(server.label) ?? id,
					mapId: text(server.mapId) ?? "unknown",
					maxPlayers: count(server.maxPlayers),
					mission: text(server.mission) ?? "",
					mode,
					players: count(server.players),
					...(text(server.playlistId)
						? { playlistId: text(server.playlistId) }
						: {}),
					status: status === "starting" || status === "quiet" ? status : "live",
					wave: waves.get(id) ?? null,
				},
			];
		});
}

export async function readPlaylists(
	api: ApiReader
): Promise<PlaylistState[] | null> {
	const answer = await api("/api/renown/playlists");
	if (
		answer.status !== 200 ||
		!isRecord(answer.body) ||
		!Array.isArray(answer.body.playlists)
	) {
		return null;
	}
	// The API built these from game-data's own PlaylistState.
	return answer.body.playlists.filter(isRecord) as unknown as PlaylistState[];
}
