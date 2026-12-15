// Reads the admin rotation answer (rotation-admin.ts) in the portal: the
// shape is checked, so a broken answer shows the page's error instead of
// half a schedule.

import { isPlaylistId } from "./playlist-ids";
import type {
	RotationAnswer,
	RotationEdit,
	RotationEntry,
	RotationPlaylist,
	RotationWindow,
} from "./rotation-admin";

type Loose = Record<string, unknown>;

function isRecord(value: unknown): value is Loose {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] | null {
	return Array.isArray(value) && value.every((item) => typeof item === "string")
		? value
		: null;
}

function list<T>(
	value: unknown,
	parse: (item: unknown) => T | null
): T[] | null {
	if (!Array.isArray(value)) {
		return null;
	}
	const items = value.map(parse);
	return items.every((item): item is T => item !== null) ? items : null;
}

function parseEntry(value: unknown): RotationEntry | null {
	if (!isRecord(value)) {
		return null;
	}
	const { id, mapLabel, subtitle, title } = value;
	return typeof id === "string" &&
		typeof mapLabel === "string" &&
		typeof subtitle === "string" &&
		typeof title === "string"
		? { id, mapLabel, subtitle, title }
		: null;
}

function parseEdit(value: unknown): RotationEdit | null {
	return isRecord(value) &&
		typeof value.at === "string" &&
		typeof value.by === "string"
		? { at: value.at, by: value.by }
		: null;
}

function parseWindow(value: unknown): RotationWindow | null {
	if (!isRecord(value)) {
		return null;
	}
	const entries = list(value.entries, parseEntry);
	const modifiers = strings(value.modifiers);
	const edited = value.edited === null ? null : parseEdit(value.edited);
	const { endsAt, key, source, startsAt, when } = value;
	if (
		!(entries && modifiers) ||
		(value.edited !== null && !edited) ||
		typeof endsAt !== "string" ||
		typeof key !== "string" ||
		typeof startsAt !== "string" ||
		(source !== "recorded" && source !== "schedule") ||
		(when !== "past" && when !== "current" && when !== "upcoming")
	) {
		return null;
	}
	return { edited, endsAt, entries, key, modifiers, source, startsAt, when };
}

function parsePlaylist(value: unknown): RotationPlaylist | null {
	if (!isRecord(value)) {
		return null;
	}
	const pool = list(value.pool, parseEntry);
	const windows = list(value.windows, parseWindow);
	const { cadenceLabel, id, label } = value;
	return pool &&
		windows &&
		typeof cadenceLabel === "string" &&
		typeof label === "string" &&
		isPlaylistId(id)
		? { cadenceLabel, id, label, pool, windows }
		: null;
}

export function parseRotationAnswer(value: unknown): RotationAnswer | null {
	if (!(isRecord(value) && typeof value.generatedAt === "string")) {
		return null;
	}
	const playlists = list(value.playlists, parsePlaylist);
	return playlists ? { generatedAt: value.generatedAt, playlists } : null;
}
