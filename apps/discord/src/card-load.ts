import { isLevelClass } from "@renown/game-data";

import { CARD_KINDS, type CardKind, type CardRequest } from "./card-request";
import {
	boardCard,
	type Card,
	classCard,
	lockerCard,
	profileCard,
	rankCard,
	statsCard,
} from "./cards";
import type { DiscordData } from "./data";
import { boardQueryOf } from "./handlers";

// The API's side of a card (GET /api/discord/card): the request read from the
// address, checked, and the card's words from the same reads the commands
// use. Public answers only: a card never shows a bar balance or a link.

const STEAM_ID = /^76561(?:19|20)\d{10}$/;

function isCardKind(value: string | null): value is CardKind {
	return CARD_KINDS.some((kind) => kind === value);
}

/** The card an address asks for, or null when it names none. */
export function cardRequestOf(params: URLSearchParams): CardRequest | null {
	const kind = params.get("kind");
	if (!isCardKind(kind)) {
		return null;
	}
	if (kind === "board") {
		const options: Record<string, string> = {};
		for (const key of [
			"board",
			"country",
			"class",
			"weapon",
			"mission",
			"map",
		]) {
			const value = params.get(key);
			if (value) {
				options[key] = value;
			}
		}
		const query = boardQueryOf(options);
		return typeof query === "string" ? null : { kind, query };
	}
	const steamId = params.get("steam") ?? "";
	if (!STEAM_ID.test(steamId)) {
		return null;
	}
	if (kind === "class") {
		const classId = params.get("class") ?? "";
		return isLevelClass(classId) ? { classId, kind, steamId } : null;
	}
	return { kind, steamId };
}

/** The card's words, or null when there is nothing to show. */
export async function loadCard(
	data: DiscordData,
	request: CardRequest
): Promise<Card | null> {
	if (request.kind === "board") {
		const answer = await data.board(request.query);
		return answer.kind === "ok" && answer.rows.length > 0
			? boardCard(request.query, answer.title, answer.rows)
			: null;
	}
	const merc = await data.findMerc(request.steamId);
	if (!merc) {
		return null;
	}
	switch (request.kind) {
		case "rank": {
			const rank = await data.rank(merc);
			return rank ? rankCard(rank) : null;
		}
		case "profile": {
			const profile = await data.profile(merc);
			return profile ? profileCard(profile) : null;
		}
		case "stats": {
			const stats = await data.stats(merc);
			return stats ? statsCard(stats) : null;
		}
		case "class": {
			const line = await data.classStats(merc, request.classId);
			return line ? classCard(line) : null;
		}
		case "locker": {
			const view = await data.locker(merc);
			return view ? lockerCard(view) : null;
		}
		default:
			return null;
	}
}
