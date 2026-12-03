// What the field map shows on each site: the chosen playlist's sites this
// rotation, what the other playlists run where, who is playing there, and
// where a map with no drawn site goes.

import type {
	ActivityServer,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
} from "@renown/game-data";

import { type Point, SITES, SPARE_SITES, twinePath } from "./field-map-sheet";

/** Another playlist on a site: the playlist, its name and the first of its
 * missions there. */
export interface OtherPlaylist {
	entry: PlaylistEntry;
	id: PlaylistId;
	label: string;
}

export interface FieldSites {
	/** Maps the chosen playlist arrives on next rotation. */
	arrivesNext: ReadonlySet<string>;
	/** The chosen playlist's first mission on each of its sites. */
	lit: ReadonlyMap<string, PlaylistEntry>;
	/** Mercs on the servers of each map right now. */
	mercs: ReadonlyMap<string, number>;
	others: ReadonlyMap<string, readonly OtherPlaylist[]>;
	/** Every site to draw: the known ones, then any map the schedule names
	 * that has no drawn site. */
	points: ReadonlyMap<string, Point>;
	/** The twine through the chosen playlist's sites. */
	route: string;
}

export function fieldSites(
	activity: readonly ActivityServer[],
	playlists: readonly PlaylistState[],
	selected: PlaylistState
): FieldSites {
	const lit = new Map<string, PlaylistEntry>();
	for (const entry of selected.current.entries) {
		if (!lit.has(entry.mapId)) {
			lit.set(entry.mapId, entry);
		}
	}
	const arrivesNext = new Set(
		selected.next.entries.map((entry) => entry.mapId)
	);
	const others = new Map<string, OtherPlaylist[]>();
	for (const state of playlists) {
		if (state.playlist.id === selected.playlist.id) {
			continue;
		}
		for (const entry of state.current.entries) {
			const list = others.get(entry.mapId) ?? [];
			if (!list.some((other) => other.id === state.playlist.id)) {
				list.push({
					entry,
					id: state.playlist.id,
					label: state.playlist.label,
				});
			}
			others.set(entry.mapId, list);
		}
	}
	const mercs = new Map<string, number>();
	for (const server of activity) {
		mercs.set(
			server.mapId,
			(mercs.get(server.mapId) ?? 0) + Math.max(0, server.players)
		);
	}
	const points = new Map<string, Point>(Object.entries(SITES));
	let spare = 0;
	for (const mapId of [...lit.keys(), ...others.keys()]) {
		if (!points.has(mapId)) {
			points.set(mapId, SPARE_SITES[spare % SPARE_SITES.length] ?? [500, 350]);
			spare += 1;
		}
	}
	const route = twinePath(
		[...lit.keys()]
			.map((mapId) => points.get(mapId))
			.filter((point): point is Point => Boolean(point))
	);
	return { arrivesNext, lit, mercs, others, points, route };
}
