// What an answer about the open perk pick means for the pick window
// (pick-screen.tsx). Only a 404 says that no pick is open. An error or a lost
// connection says nothing about the pick, so the window keeps what it shows
// and asks again. The API's time in the answer sets the site clock
// (site-clock.ts): on a device clock that runs fast an open pick would read as
// over.

import { parseRunPick, type RunPick } from "@renown/game-data";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";
import { askSiteTime, siteTime } from "../site-clock";

export type PickAnswer =
	| { kind: "down"; message: string }
	| { kind: "none"; message: string }
	| { kind: "open"; pick: RunPick }
	| { feature: SteamFeature; kind: "steam" };

export type PickLoad = PickAnswer | { kind: "loading" };

const TRYING = "This page keeps trying. The game shows your picks in its menu.";

/** No answer that says anything about the pick. */
export const PICK_DOWN: PickAnswer = {
	kind: "down",
	message: `Renown does not answer right now. ${TRYING}`,
};

export async function readPickAnswer(response: Response): Promise<PickAnswer> {
	if (response.status === 401) {
		return {
			kind: "none",
			message: "This window opens from the game. Pick your perk there.",
		};
	}
	const feature = await steamRequiredIn(response);
	if (feature) {
		return { feature, kind: "steam" };
	}
	if (response.status === 404) {
		return {
			kind: "none",
			message: "No perk to pick right now. You can close this window.",
		};
	}
	if (!response.ok) {
		return PICK_DOWN;
	}
	const pick = parseRunPick(await response.json().catch(() => null));
	return pick
		? { kind: "open", pick }
		: { kind: "down", message: `This pick could not be read. ${TRYING}` };
}

/** Asks for the open pick. Throws without a connection. */
export async function askPick(
	url: string,
	signal?: AbortSignal
): Promise<PickAnswer> {
	const hear = askSiteTime();
	const answer = await readPickAnswer(
		await fetch(url, { credentials: "include", signal })
	);
	if (answer.kind === "open" && answer.pick.serverTime) {
		hear(answer.pick.serverTime);
	}
	return answer;
}

/** Whole seconds to a pick's deadline at a time of the device's clock; null
 * without a readable deadline. */
export function pickSecondsLeft(
	expiresAt: string,
	deviceNow: number
): number | null {
	const end = Date.parse(expiresAt);
	return Number.isFinite(end)
		? Math.max(0, Math.ceil((end - siteTime(deviceNow)) / 1000))
		: null;
}

/** What the window shows after an answer: an open pick stays through an
 * outage, as the game still waits for it. */
export function afterAnswer(current: PickLoad, answer: PickAnswer): PickLoad {
	return answer.kind === "down" && current.kind === "open" ? current : answer;
}

/**
 * The heading with no pick on screen. "Nothing to pick" is only for an answer
 * that says so: without Steam, or without an answer, the site cannot know.
 */
export function emptyTitle(load: PickLoad): string {
	switch (load.kind) {
		case "loading":
			return "Opening the crate";
		case "steam":
			return "Perk picks";
		case "down":
			return "Renown did not answer";
		default:
			return "Nothing to pick";
	}
}
