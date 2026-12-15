// The team beside the live map: a row per merc, from the squad's report and,
// once the radar sends positions, their health and place on the map. A merc
// the radar does not show yet still has a row, so the panel never waits for
// the radar. Pure; live-radar-side.tsx draws it.

import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";

import { boardName } from "./live-board-rules";
import type { RadarMarker } from "./live-radar-markers";
import { isDeployed, isMercDown, mercStanding } from "./live-standing";

export type TeamRow = Pick<
	RadarMarker,
	| "alive"
	| "avatarUrl"
	| "bot"
	| "classId"
	| "health"
	| "id"
	| "isYou"
	| "label"
	| "player"
	| "team"
> & {
	/** On the map right now, so a click on the row opens their card. */
	onMap: boolean;
};

function offMap(player: LiveMatchPlayer): TeamRow {
	return {
		// Still joining is not down.
		alive: !isMercDown(player),
		avatarUrl: player.bot ? null : player.avatarUrl,
		bot: player.bot === true,
		classId: player.classId,
		health: null,
		id: player.id,
		isYou: player.isYou,
		label: boardName(player),
		onMap: false,
		player,
		team: "red",
	};
}

/** The squad in its order, then anybody only the radar knows. */
export function teamRows(
	players: readonly LiveMatchPlayer[],
	markers: readonly RadarMarker[]
): TeamRow[] {
	const placed = new Map(markers.map((marker) => [marker.id, marker]));
	return [
		...players.map((player) => {
			const marker = placed.get(player.id);
			return marker ? { ...marker, onMap: true } : offMap(player);
		}),
		...markers
			.filter((marker) => marker.player === null)
			.map((marker) => ({ ...marker, onMap: true })),
	];
}

export interface TeamState {
	kind: "down" | "joining" | "ready" | "waiting";
	label: string;
}

/** What a row says at its end: down, still joining, or, between waves,
 * ready or not. Null when there is nothing to say. */
export function teamState(
	row: TeamRow,
	phase: LiveMatch["phase"]
): TeamState | null {
	if (row.player && !isDeployed(row.player)) {
		return { kind: "joining", label: mercStanding(row.player) };
	}
	if (!row.alive) {
		return { kind: "down", label: "Down" };
	}
	const ready = row.player?.ready;
	if (phase !== "setup" || row.bot || typeof ready !== "boolean") {
		return null;
	}
	return ready
		? { kind: "ready", label: "Ready" }
		: { kind: "waiting", label: "Not ready" };
}
