import {
	type PlaylistEntry,
	type PlaylistId,
	type PlaylistOverrides,
	type PlaylistState,
	playlistOverrideKey,
	type RecordedWindow,
	type RenownAdminConfig,
	recordedWindowOf,
} from "@renown/game-data";
import { Effect } from "effect";

import { orUnavailable } from "./http";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

// The admin rotation page's two collections. renown_playlist_overrides holds
// staff edits to single playlist windows, which readRenownConfig adds to the
// config so the site and the game servers both follow them.
// renown_playlist_history keeps each window as the API served it, so the
// page shows what really ran, not what today's settings would pick.

const OVERRIDES = "renown_playlist_overrides";
const HISTORY = "renown_playlist_history";
/** How far back edits and recorded windows are read: six weeks of a weekly
 * playlist, with room to spare. */
const KEEP_MS = 60 * 86_400_000;

interface StoredOverride {
	_id: string;
	editedAt: string;
	editedBy: string;
	endsAt: Date;
	entries: PlaylistEntry[];
	key: string;
	playlistId: PlaylistId;
}

type StoredWindow = RecordedWindow & {
	_id: string;
	endsAtDate: Date;
	recordedAt: Date;
};

function since(now: Date): Date {
	return new Date(now.getTime() - KEEP_MS);
}

/** Staff edits to windows that ended in the last 60 days or are still to
 * come; none when the collection cannot be read. */
export function readPlaylistOverrides(now: Date) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection<StoredOverride>(OVERRIDES)
				.find({ endsAt: { $gte: since(now) } })
				.toArray()
		);
		const overrides: PlaylistOverrides = Object.fromEntries(
			rows.map((row) => [
				row._id,
				{
					editedAt: row.editedAt,
					editedBy: row.editedBy,
					entries: row.entries,
				},
			])
		);
		return overrides;
	}).pipe(orDefault((): PlaylistOverrides => ({})));
}

/** Saves staff's missions for one window, or drops the edit (null). */
export function savePlaylistOverride(edit: {
	at: Date;
	by: string;
	endsAt: string;
	entries: readonly PlaylistEntry[] | null;
	key: string;
	playlistId: PlaylistId;
}) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const id = playlistOverrideKey(edit.playlistId, edit.key);
		const { entries } = edit;
		yield* database.run(async (db) => {
			const overrides = db.collection<StoredOverride>(OVERRIDES);
			if (entries === null) {
				await overrides.deleteOne({ _id: id });
				return;
			}
			await overrides.updateOne(
				{ _id: id },
				{
					$set: {
						editedAt: edit.at.toISOString(),
						editedBy: edit.by,
						endsAt: new Date(edit.endsAt),
						entries: [...entries],
						key: edit.key,
						playlistId: edit.playlistId,
					},
				},
				{ upsert: true }
			);
		});
	}).pipe(orUnavailable("Could not save the rotation"));
}

/** What this process last recorded per window, so a quiet read writes nothing. */
const recorded = new Map<string, string>();

/** For tests: record every window again. */
export function forgetRecordedWindows(): void {
	recorded.clear();
}

/**
 * Records each playlist's running window as served, once per change. Never
 * fails the answer it rides on: a failed write is tried again next read.
 */
export function recordPlaylistWindows(
	states: readonly PlaylistState[],
	config: Partial<RenownAdminConfig>,
	now: Date
) {
	return Effect.gen(function* () {
		const database = yield* Database;
		for (const state of states) {
			const row = recordedWindowOf(state.playlist.id, state.current, config);
			const id = playlistOverrideKey(row.playlistId, row.key);
			const signature = JSON.stringify([
				row.entries.map((entry) => entry.id),
				row.modifiers,
				row.edited,
			]);
			if (recorded.get(id) === signature) {
				continue;
			}
			yield* database.run((db) =>
				db.collection<StoredWindow>(HISTORY).updateOne(
					{ _id: id },
					{
						$set: {
							...row,
							endsAtDate: new Date(row.endsAt),
							recordedAt: now,
						},
					},
					{ upsert: true }
				)
			);
			recorded.set(id, signature);
		}
	}).pipe(Effect.ignore);
}

/** Windows recorded in the last 60 days; none when they cannot be read. */
export function readRecordedWindows(now: Date) {
	return Effect.gen(function* () {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection<StoredWindow>(HISTORY)
				.find({ endsAtDate: { $gte: since(now) } })
				.toArray()
		);
		return rows.map(
			({
				_id: _ignoredId,
				endsAtDate: _ignoredEnd,
				recordedAt: _ignoredAt,
				...row
			}): RecordedWindow => row
		);
	}).pipe(orDefault((): RecordedWindow[] => []));
}
