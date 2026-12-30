// What an answer about the open perk pick means for the pick window
// (pick-screen.tsx). Only a 404 says that no pick is open. An error or a lost
// connection says nothing about the pick, so the window keeps what it shows
// and asks again. The API's time in the answer sets the site clock
// (site-clock.ts): on a device clock that runs fast an open pick would read as
// over.

import { parseRunPick, type RunPick } from "@renown/game-data";

import { limited } from "@/lib/request-limit";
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

/** Asks for the open pick. Throws without a connection, or without an answer
 * in time (lib/request-limit.ts). */
export async function askPick(
	url: string,
	signal?: AbortSignal
): Promise<PickAnswer> {
	const hear = askSiteTime();
	const answer = await readPickAnswer(
		await fetch(url, { credentials: "include", signal: limited(signal) })
	);
	if (answer.kind === "open" && answer.pick.serverTime) {
		hear(answer.pick.serverTime);
	}
	return answer;
}

/** What a press on a card came to. */
export interface PickPress {
	answer: PickAnswer;
	/** Why the merc has to press again, or null. */
	error: string | null;
}

/**
 * Takes one offer of a pick, once. Without a clear yes it asks what the API
 * has saved before it answers: a press whose answer was lost may count, and
 * the cards must not come back open for a pick that is taken (#946). The API
 * takes one offer per pick, so a second press never adds an upgrade.
 */
export async function takeOffer(
	url: string,
	offer: { offerId: string; pickId: string }
): Promise<PickPress> {
	let error = "That did not go through. Try again.";
	try {
		const response = await fetch(url, {
			body: JSON.stringify(offer),
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			method: "POST",
			signal: limited(),
		});
		const pick = response.ok ? parseRunPick(await response.json()) : null;
		if (pick) {
			return { answer: { kind: "open", pick }, error: null };
		}
		if (response.status === 409) {
			error = "That pick has closed.";
		}
	} catch {
		// No answer, or half of one.
	}
	const answer = await askPick(url).catch(() => PICK_DOWN);
	const settled =
		answer.kind === "open" &&
		(answer.pick.chosen !== null || answer.pick.pickId !== offer.pickId);
	return { answer, error: settled ? null : error };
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
 * outage, as the game still waits for it. A taken one stays taken: an answer
 * that says otherwise was asked for before the press. */
export function afterAnswer(current: PickLoad, answer: PickAnswer): PickLoad {
	if (current.kind !== "open") {
		return answer;
	}
	const old =
		answer.kind === "open" &&
		answer.pick.pickId === current.pick.pickId &&
		current.pick.chosen !== null &&
		answer.pick.chosen === null;
	return old || answer.kind === "down" ? current : answer;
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
