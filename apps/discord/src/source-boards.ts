import type { PlaylistState } from "@renown/game-data";

import type { BoardAnswer, BoardQuery, BoardRow, LiveServer } from "./data";
import { boardTitle } from "./embeds";

// The public reads of the bot's real data: boards, live servers and the
// playlists, asked of the API's own public routes (no session), so the bot
// shows exactly what renown.tf shows anyone, filters and privacy included.
// A board or filter the API does not have yet answers "closed".

/** One request to the API's own routes, answered with its status and JSON. */
export type ApiReader = (
	path: string
) => Promise<{ status: number; body: unknown }>;

export const COUNTRY_SOON =
	"Country boards open soon. Leave out the country for the worldwide board.";
export const BOARD_SOON = "That board is not open yet.";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() ? value : undefined;
}

function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, value)
		: 0;
}

function countryOf(value: unknown): string | null {
	return typeof value === "string" && /^[A-Z]{2}$/.test(value) ? value : null;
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

/** Any board, as the API answers it today. */
export async function readBoard(
	api: ApiReader,
	query: BoardQuery
): Promise<BoardAnswer> {
	const answer = await api(boardPath(query));
	if (answer.status === 400 || answer.status === 404) {
		return { kind: "closed", reason: BOARD_SOON };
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
	// An API without the country filter answers the worldwide board, with no
	// country on its entries: never pass that off as one country's board.
	if (
		query.country &&
		entries.length > 0 &&
		!entries.every((entry) => "country" in entry)
	) {
		return { kind: "closed", reason: COUNTRY_SOON };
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
	return { kind: "ok", rows, title: boardTitle(query) };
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
