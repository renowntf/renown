import type { BoardQuery } from "./data";
import { siteLink } from "./style";

// Which card an answer shows, as the address Discord loads it from:
// renown.tf/discord/card?kind=rank&steam=... The site asks the API for the
// card's words (GET /api/discord/card, card-load.ts) and draws them, so the
// address carries ids only, never text.

export const CARD_KINDS = [
	"rank",
	"profile",
	"stats",
	"class",
	"board",
	"locker",
] as const;
export type CardKind = (typeof CARD_KINDS)[number];

export type CardRequest =
	| { kind: "rank" | "profile" | "stats" | "locker"; steamId: string }
	| { kind: "class"; steamId: string; classId: string }
	| { kind: "board"; query: BoardQuery };

/** The card's path on the site. */
export const CARD_PATH = "/discord/card";

/** Discord keeps a picture by its address, so the address changes every
 *  five minutes and a card is never older than that. */
export const CARD_REFRESH_MS = 5 * 60_000;

/** The query a card request is sent with, in a fixed order. */
export function cardQuery(request: CardRequest): URLSearchParams {
	const params = new URLSearchParams({ kind: request.kind });
	if (request.kind === "board") {
		const { query } = request;
		params.set("board", query.board);
		for (const [key, value] of [
			["country", query.country],
			["class", query.classId],
			["weapon", query.weaponId],
			["mission", query.missionId],
			["map", query.mapId],
		] as const) {
			if (value) {
				params.set(key, value);
			}
		}
		return params;
	}
	params.set("steam", request.steamId);
	if (request.kind === "class") {
		params.set("class", request.classId);
	}
	return params;
}

/** The picture's address for an embed. */
export function cardUrl(
	siteUrl: string,
	request: CardRequest,
	now: number = Date.now()
): string {
	const params = cardQuery(request);
	params.set("v", String(Math.floor(now / CARD_REFRESH_MS)));
	return siteLink(siteUrl, `${CARD_PATH}?${params.toString()}`);
}
