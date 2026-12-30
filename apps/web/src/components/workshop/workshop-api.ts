// The workshop's requests to the API. Every one is safe to send again.

import { env } from "@renown/env/web";
import {
	type OwnPlayerMission,
	type PlayerMission,
	type PlayerMissionPlayAnswer,
	playerMissionPopfileName,
} from "@renown/game-data";

import { filledText, isRecord } from "@/lib/api-read";
import { readWithProgress, saveBlob } from "@/lib/download-file";
import { limited } from "@/lib/request-limit";
import { steppedFetch } from "@/lib/second-step";
import { type SteamFeature, steamRequiredOf } from "@/lib/steam-required";

import { changeMade } from "./mission-play-words";
import type { SaveAnswer } from "./mission-saver";
import {
	parseMissionPlay,
	parseOwnMission,
	parseOwnMissions,
} from "./workshop-parse";

const MAKER_API = "/api/renown/mission-maker";
const SHARED_API = "/api/renown/player-missions";
const TAKEDOWN_API = "/api/renown/admin/player-missions";
/** How often a signed-out editor looks whether its maker is back. */
const SIGNED_OUT_MS = 30_000;
const AWAY = "The workshop could not be reached.";

const apiUrl = (path: string) => new URL(path, env.NEXT_PUBLIC_SERVER_URL);

interface Reply {
	body: unknown;
	response: Response;
}

/** Asks the API once. Null when the request did not get through. */
async function ask(path: string, init: RequestInit): Promise<Reply | null> {
	try {
		const response = await fetch(apiUrl(path), {
			cache: "no-store",
			credentials: "include",
			...init,
		});
		return { body: await response.json().catch(() => null), response };
	} catch {
		return null;
	}
}

/** The API's own words for a refusal. */
function messageOf(reply: Reply | null): string {
	const body = reply?.body;
	return (isRecord(body) ? filledText(body.error) : null) ?? AWAY;
}

/** The save on its way: a page that lists the missions waits for it, so the
 * list never shows the mission as it was before the last change. */
let lastSave: Promise<unknown> = Promise.resolve();
/** The end of the editor that was open last: it may send two saves. */
let lastEditor: Promise<unknown> = Promise.resolve();

/** Makes the list of missions wait until an editor is done. */
export function listAfter(editor: Promise<unknown>): void {
	lastEditor = editor;
}

export type Loaded<T> =
	| { kind: "failed" }
	| { kind: "loaded"; value: T }
	| { kind: "missing" }
	| { kind: "signed-out" };

function loaded<T>(reply: Reply | null, value: T | null): Loaded<T> {
	switch (reply?.response.status) {
		case 200:
			return value === null ? { kind: "failed" } : { kind: "loaded", value };
		case 401:
			return { kind: "signed-out" };
		case 404:
			return { kind: "missing" };
		default:
			return { kind: "failed" };
	}
}

export async function loadOwnMissions(): Promise<Loaded<OwnPlayerMission[]>> {
	await lastEditor;
	await lastSave;
	const reply = await ask(MAKER_API, {});
	return loaded(reply, parseOwnMissions(reply?.body));
}

export async function loadOwnMission(
	id: string
): Promise<Loaded<OwnPlayerMission>> {
	await lastSave;
	const reply = await ask(`${MAKER_API}/${id}`, {});
	return loaded(reply, parseOwnMission(reply?.body));
}

function saveAnswer(reply: Reply | null, revision: number): SaveAnswer {
	const own = reply?.response.ok ? parseOwnMission(reply.body) : null;
	if (own) {
		return { kind: "saved", own };
	}
	const message = messageOf(reply);
	switch (reply?.response.status) {
		case 409:
			return { kind: "changed", message };
		case 400:
		case 403:
		case 413:
			return { kind: "refused", message, over: false };
		case 401:
			// What is on the screen stays, and saves once they are back.
			return {
				kind: "later",
				message: "You are signed out. Sign in again in another tab.",
				waitMs: SIGNED_OUT_MS,
			};
		case 404:
			// A new mission is never missing: the id is somebody else's.
			return revision === 0
				? { kind: "taken", message }
				: { kind: "refused", message, over: true };
		case 429: {
			const seconds = Number(reply?.response.headers.get("Retry-After"));
			return seconds > 0
				? { kind: "later", message, waitMs: seconds * 1000 }
				: { kind: "later", message };
		}
		default:
			return { kind: "later", message };
	}
}

export async function saveMission(
	id: string,
	mission: PlayerMission,
	revision: number
): Promise<SaveAnswer> {
	const sent = ask(`${MAKER_API}/${id}`, {
		body: JSON.stringify({ mission, revision }),
		headers: { "content-type": "application/json" },
		// The last save goes through when the tab closes right after a change.
		keepalive: true,
		method: "PUT",
	});
	lastSave = sent;
	return saveAnswer(await sent, revision);
}

export type Changed = { own: OwnPlayerMission } | { problem: string };

/** Puts the save the maker has on the screen on the mission's page, or
 * takes the page away (null). */
export async function shareMission(
	id: string,
	revision: number | null
): Promise<Changed> {
	const reply = await ask(
		`${MAKER_API}/${id}/share`,
		revision === null
			? { method: "DELETE" }
			: {
					body: JSON.stringify({ revision }),
					headers: { "content-type": "application/json" },
					method: "POST",
				}
	);
	const own = reply?.response.ok ? parseOwnMission(reply.body) : null;
	return own ? { own } : { problem: messageOf(reply) };
}

/** Null when the mission is gone, or why it is not. */
export async function deleteMission(id: string): Promise<string | null> {
	const reply = await ask(`${MAKER_API}/${id}`, { method: "DELETE" });
	return reply?.response.ok ? null : messageOf(reply);
}

/** Saves the mission as a .pop file: the maker's own draft, or a shared one. */
export async function downloadPopfile(
	file: { id: string; mission: PlayerMission; own: boolean },
	report: (progress: number) => void
): Promise<void> {
	const { id, mission, own } = file;
	const response = await fetch(
		apiUrl(`${own ? MAKER_API : SHARED_API}/${id}/mission.pop`),
		own ? { cache: "no-store", credentials: "include" } : {}
	);
	if (!response.ok) {
		const body: unknown = await response.json().catch(() => null);
		throw new Error(messageOf({ body, response }));
	}
	saveBlob(
		await readWithProgress(response, report),
		`${playerMissionPopfileName(mission, id)}.pop`
	);
}

export type PlayAnswer =
	| { kind: "answer"; value: PlayerMissionPlayAnswer }
	/** An API from before missions could be started on a Renown server. */
	| { kind: "missing" }
	/** `feature` is set when the account has no Steam. */
	| { feature: SteamFeature | null; kind: "problem"; message: string };

/**
 * Reads what the start button shows, or starts or stops the mission and reads
 * it after (apps/server/src/routes/player-mission-play.ts). A change whose
 * answer was lost may be made all the same: it is never sent again, what the
 * button shows now says whether it went through (#946).
 */
export async function askMissionPlay(
	id: string,
	change?: "start" | "stop"
): Promise<PlayAnswer> {
	const inits: Record<"start" | "stop", RequestInit> = {
		start: {
			body: "{}",
			headers: { "content-type": "application/json" },
			method: "POST",
		},
		stop: { method: "DELETE" },
	};
	const play = (init: RequestInit) =>
		ask(`${SHARED_API}/${id}/play`, { ...init, signal: limited() });
	const reply = await play(change ? inits[change] : {});
	const value = reply?.response.ok ? parseMissionPlay(reply.body) : null;
	if (value) {
		return { kind: "answer", value };
	}
	if (change && (!reply || reply.response.ok)) {
		const now = await play({});
		const shown = now?.response.ok ? parseMissionPlay(now.body) : null;
		if (shown && changeMade(change, id, shown)) {
			return { kind: "answer", value: shown };
		}
	}
	if (!change && reply?.response.status === 404) {
		return { kind: "missing" };
	}
	return {
		feature: reply ? steamRequiredOf(reply.response.status, reply.body) : null,
		kind: "problem",
		message: messageOf(reply),
	};
}

/** Staff take a shared page down with a reason, or put it back (null).
 * Null when it is done, or why it is not. */
export async function setTakedown(
	id: string,
	reason: string | null
): Promise<string | null> {
	const init: RequestInit =
		reason === null
			? { method: "DELETE" }
			: {
					body: JSON.stringify({ reason }),
					headers: { "content-type": "application/json" },
					method: "POST",
				};
	try {
		const response = await steppedFetch(
			apiUrl(`${TAKEDOWN_API}/${id}/takedown`),
			{ cache: "no-store", credentials: "include", ...init }
		);
		const body: unknown = await response.json().catch(() => null);
		return response.ok ? null : messageOf({ body, response });
	} catch {
		return AWAY;
	}
}
