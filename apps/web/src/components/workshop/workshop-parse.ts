// The API's answers about player missions, checked. The mission itself goes
// through the same reader the API saves with (readPlayerMission), so a page
// never draws a robot or a map the site does not know.

import {
	type OwnPlayerMission,
	PLAYER_MISSION_ID,
	type PlayerMission,
	readPlayerMission,
	type SharedPlayerMission,
} from "@renown/game-data";

import { filledText, isoTime, isRecord, parsedList } from "@/lib/api-read";

function idOf(value: unknown): string | null {
	return typeof value === "string" && PLAYER_MISSION_ID.test(value)
		? value
		: null;
}

function missionOf(value: unknown): PlayerMission | null {
	const read = readPlayerMission(value);
	return "value" in read ? read.value : null;
}

function sharedOf(value: unknown): OwnPlayerMission["shared"] {
	const at = isRecord(value) ? isoTime(value.at) : null;
	return at && isRecord(value) ? { at, current: value.current === true } : null;
}

function takenDownOf(value: unknown): OwnPlayerMission["takenDown"] {
	const at = isRecord(value) ? isoTime(value.at) : null;
	return at && isRecord(value)
		? { at, reason: filledText(value.reason) ?? "" }
		: null;
}

export function parseOwnMission(value: unknown): OwnPlayerMission | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = idOf(value.id);
	const mission = missionOf(value.mission);
	const updatedAt = isoTime(value.updatedAt);
	const { revision } = value;
	if (!(id && mission && updatedAt && Number.isInteger(revision))) {
		return null;
	}
	return {
		id,
		mission,
		revision: revision as number,
		shared: sharedOf(value.shared),
		takenDown: takenDownOf(value.takenDown),
		updatedAt,
	};
}

export function parseOwnMissions(value: unknown): OwnPlayerMission[] | null {
	return isRecord(value) && Array.isArray(value.missions)
		? parsedList(value.missions, parseOwnMission)
		: null;
}

export function parseSharedMission(value: unknown): SharedPlayerMission | null {
	if (!(isRecord(value) && isRecord(value.maker))) {
		return null;
	}
	const id = idOf(value.id);
	const mission = missionOf(value.mission);
	const name = filledText(value.maker.name);
	const sharedAt = isoTime(value.sharedAt);
	return id && mission && name && sharedAt
		? {
				id,
				maker: { name, steamId: filledText(value.maker.steamId) },
				mission,
				sharedAt,
			}
		: null;
}
