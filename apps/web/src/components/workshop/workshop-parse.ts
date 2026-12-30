// The API's answers about player missions, checked. The mission itself goes
// through the same reader the API saves with (readPlayerMission), so a page
// never draws a robot or a map the site does not know.

import {
	type OwnPlayerMission,
	PLAYER_MISSION_ID,
	type PlayerMission,
	type PlayerMissionPlayAnswer,
	type PlayerMissionRun,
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

/** The address goes into a steam://connect link, so it must be a plain host
 * and port. */
const CONNECT_ADDRESS = /^[A-Za-z0-9.-]{1,120}:[0-9]{1,5}$/;

function runOf(value: unknown): PlayerMissionRun | null {
	if (!isRecord(value)) {
		return null;
	}
	const { state } = value;
	const address = filledText(value.connectAddress);
	const missionId = idOf(value.missionId);
	const startedAt = isoTime(value.startedAt);
	if (
		!(missionId && startedAt) ||
		(state !== "ended" && state !== "ready" && state !== "starting")
	) {
		return null;
	}
	return {
		canStop: value.canStop === true,
		connectAddress: address && CONNECT_ADDRESS.test(address) ? address : null,
		ended: filledText(value.ended),
		missionId,
		server: filledText(value.server) ?? "A Renown server",
		startedAt,
		state,
	};
}

/** The start button's answer (#360), or null when it is not one. */
export function parseMissionPlay(
	value: unknown
): PlayerMissionPlayAnswer | null {
	if (
		!(
			isRecord(value) &&
			typeof value.free === "boolean" &&
			typeof value.party === "number"
		)
	) {
		return null;
	}
	return {
		blocked: filledText(value.blocked),
		free: value.free,
		party: value.party,
		run: runOf(value.run),
	};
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
