// The admin rotation page (GET /api/renown/admin/rotations): every enabled
// playlist's recent windows, the one running and the ones coming, staff
// edits on them, and the missions staff may put in a window. An edit
// (playlist-overrides.ts) replaces a window's picks for the site and the
// game servers alike, since both read the schedule through
// playlistWindowAt.

import type { RenownAdminConfig } from "./admin-config";
import { resolveAdminConfig } from "./admin-config-resolve";
import { MODIFIERS } from "./modifiers";
import type { PlaylistId } from "./playlist-ids";
import {
	overrideEntry,
	type PlaylistOverride,
	playlistOverrideKey,
} from "./playlist-overrides";
import { enabledPlaylists } from "./playlist-state";
import type {
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistWindow,
} from "./playlist-types";
import { playlistWindowAt } from "./playlist-window";
import { playlistWindowBounds } from "./playlist-window-bounds";

/** Windows shown before the running one, and after it. */
export const ROTATION_PAST = 6;
export const ROTATION_UPCOMING = 4;
/** The most missions a window may hold after an edit. */
export const ROTATION_MAX_ENTRIES = 12;
/** Windows either side whose picks make up the missions a window may take. */
const POOL_REACH = 30;

export interface RotationEntry {
	id: string;
	mapLabel: string;
	subtitle: string;
	title: string;
}

export interface RotationEdit {
	at: string;
	by: string;
}

export type RotationWhen = "current" | "past" | "upcoming";

export interface RotationWindow {
	/** Staff's edit, or null for the window's own picks. */
	edited: RotationEdit | null;
	endsAt: string;
	entries: readonly RotationEntry[];
	key: string;
	/** Modifier names. */
	modifiers: readonly string[];
	/** "recorded": what the API served then; "schedule": worked out from
	 * today's settings, for a window that ran before it was recorded. */
	source: "recorded" | "schedule";
	startsAt: string;
	when: RotationWhen;
}

export interface RotationPlaylist {
	cadenceLabel: string;
	id: PlaylistId;
	label: string;
	/** The missions an edit may put in this playlist's windows. */
	pool: readonly RotationEntry[];
	windows: readonly RotationWindow[];
}

export interface RotationAnswer {
	generatedAt: string;
	playlists: readonly RotationPlaylist[];
}

/** A window as the API records it once it runs (renown_playlist_history). */
export interface RecordedWindow {
	edited: RotationEdit | null;
	endsAt: string;
	entries: readonly RotationEntry[];
	key: string;
	/** Modifier ids. */
	modifiers: readonly string[];
	playlistId: PlaylistId;
	startsAt: string;
}

/** What staff ask: a window's missions in order, or null for its own picks. */
export interface RotationEditRequest {
	entryIds: readonly string[] | null;
	key: string;
	playlistId: PlaylistId;
}

function rotationEntry(entry: PlaylistEntry): RotationEntry {
	return {
		id: entry.id,
		mapLabel: entry.mapLabel,
		subtitle: entry.subtitle,
		title: entry.title,
	};
}

function editOf(override: PlaylistOverride | undefined): RotationEdit | null {
	return override ? { at: override.editedAt, by: override.editedBy } : null;
}

function modifierLabel(id: string): string {
	return MODIFIERS.find((modifier) => modifier.id === id)?.label ?? id;
}

/** The window that starts at `startsAt`, as it stands at its start. */
function windowFrom(
	playlist: PlaylistDefinition,
	startsAt: number,
	config: RenownAdminConfig
): PlaylistWindow {
	return playlistWindowAt(playlist, new Date(startsAt), config);
}

function previousStart(playlist: PlaylistDefinition, startsAt: number): number {
	return playlistWindowBounds(
		playlist,
		new Date(startsAt - 1)
	).startsAt.getTime();
}

/** The window running at `date`, `past` before it and `upcoming` after it. */
function windowsAround(
	playlist: PlaylistDefinition,
	date: Date,
	config: RenownAdminConfig,
	past: number,
	upcoming: number
): { when: RotationWhen; window: PlaylistWindow }[] {
	const current = playlistWindowAt(playlist, date, config);
	const before: { when: RotationWhen; window: PlaylistWindow }[] = [];
	let start = Date.parse(current.startsAt);
	for (let step = 0; step < past; step++) {
		start = previousStart(playlist, start);
		before.unshift({
			when: "past",
			window: windowFrom(playlist, start, config),
		});
	}
	const after: { when: RotationWhen; window: PlaylistWindow }[] = [];
	let next = Date.parse(current.endsAt);
	for (let step = 0; step < upcoming; step++) {
		const window = windowFrom(playlist, next, config);
		after.push({ when: "upcoming", window });
		next = Date.parse(window.endsAt);
	}
	return [...before, { when: "current", window: current }, ...after];
}

/**
 * The missions an edit may put in a playlist's windows: whatever its own
 * picks hold over the windows around `date`, without staff edits, so an edit
 * keeps to the playlist's rules (its modes, maps and wave counts).
 */
export function rotationPool(
	playlist: PlaylistDefinition,
	date: Date,
	config: RenownAdminConfig
): readonly PlaylistEntry[] {
	const plain: RenownAdminConfig = { ...config, playlistOverrides: undefined };
	const seen = new Map<string, PlaylistEntry>();
	for (const { window } of windowsAround(
		playlist,
		date,
		plain,
		POOL_REACH,
		POOL_REACH
	)) {
		for (const entry of window.entries) {
			if (!seen.has(entry.id)) {
				seen.set(entry.id, overrideEntry(entry));
			}
		}
	}
	return [...seen.values()].sort(
		(a, b) =>
			a.title.localeCompare(b.title) || a.mapLabel.localeCompare(b.mapLabel)
	);
}

/** A running window as the API records it. */
export function recordedWindowOf(
	playlistId: PlaylistId,
	window: PlaylistWindow,
	config: Partial<RenownAdminConfig>
): RecordedWindow {
	return {
		edited: editOf(
			config.playlistOverrides?.[playlistOverrideKey(playlistId, window.key)]
		),
		endsAt: window.endsAt,
		entries: window.entries.map(rotationEntry),
		key: window.key,
		modifiers: [...window.modifiers],
		playlistId,
		startsAt: window.startsAt,
	};
}

/** The admin rotation page's answer at `now`. */
export function rotationAnswer(
	now: Date,
	config: Partial<RenownAdminConfig> | undefined,
	recorded: readonly RecordedWindow[]
): RotationAnswer {
	const resolved = resolveAdminConfig(config, now);
	const playlists = enabledPlaylists(resolved).map((playlist) => {
		const windows = windowsAround(
			playlist,
			now,
			resolved,
			ROTATION_PAST,
			ROTATION_UPCOMING
		).map(({ when, window }): RotationWindow => {
			const kept =
				when === "past"
					? recorded.find(
							(row) => row.playlistId === playlist.id && row.key === window.key
						)
					: undefined;
			if (kept) {
				return {
					edited: kept.edited,
					endsAt: kept.endsAt,
					entries: kept.entries,
					key: kept.key,
					modifiers: kept.modifiers.map(modifierLabel),
					source: "recorded",
					startsAt: kept.startsAt,
					when,
				};
			}
			return {
				edited: editOf(
					resolved.playlistOverrides?.[
						playlistOverrideKey(playlist.id, window.key)
					]
				),
				endsAt: window.endsAt,
				entries: window.entries.map(rotationEntry),
				key: window.key,
				modifiers: window.modifiers.map(modifierLabel),
				source: when === "past" ? "schedule" : "recorded",
				startsAt: window.startsAt,
				when,
			};
		});
		return {
			cadenceLabel: playlist.cadenceLabel,
			id: playlist.id,
			label: playlist.label,
			pool: rotationPool(playlist, now, resolved).map(rotationEntry),
			windows,
		};
	});
	return { generatedAt: now.toISOString(), playlists };
}

/** What an edit saves: the window's end and its missions (null to reset). */
export type RotationEditPlan =
	| { endsAt: string; entries: readonly PlaylistEntry[] | null }
	| { problem: string };

/**
 * Checks an edit against the schedule at `now`: only the running window
 * and the ones coming may change, and only to missions from the
 * playlist's pool, each once.
 */
export function rotationEditPlan(
	request: RotationEditRequest,
	now: Date,
	config: Partial<RenownAdminConfig> | undefined
): RotationEditPlan {
	const resolved = resolveAdminConfig(config, now);
	const playlist = enabledPlaylists(resolved).find(
		(entry) => entry.id === request.playlistId
	);
	if (!playlist) {
		return { problem: "That playlist is switched off" };
	}
	const open = windowsAround(playlist, now, resolved, 0, ROTATION_UPCOMING);
	const target = open.find(({ window }) => window.key === request.key);
	if (!target) {
		return {
			problem: "Only the running window and the next ones can be changed",
		};
	}
	const endsAt = target.window.endsAt;
	if (request.entryIds === null) {
		return { endsAt, entries: null };
	}
	const ids = request.entryIds;
	if (ids.length === 0 || ids.length > ROTATION_MAX_ENTRIES) {
		return {
			problem: `A window holds 1 to ${ROTATION_MAX_ENTRIES} missions`,
		};
	}
	if (new Set(ids).size !== ids.length) {
		return { problem: "A mission can be in a window only once" };
	}
	const pool = rotationPool(playlist, now, resolved);
	const entries: PlaylistEntry[] = [];
	for (const id of ids) {
		const entry = pool.find((candidate) => candidate.id === id);
		if (!entry) {
			return { problem: `${id} is not in ${playlist.label}'s pool` };
		}
		entries.push(entry);
	}
	return { endsAt, entries };
}
