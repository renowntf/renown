// Reading the API's trade answers on the site. Anything malformed is
// dropped, not guessed.

import { isRecord } from "../lib/numbers";
import { nonNegativeInt, oneOf, parsedList } from "../lib/parse";
import { TRADE_CHAT_MAX, TRADE_MESSAGE_MAX } from "./limits";
import type {
	LiveTrade,
	LiveTradeSide,
	LiveTradeStatus,
	TradeBoard,
	TradeOffer,
	TradeOfferStatus,
	TradePartner,
	TradePartnerSource,
	TradePlayer,
} from "./answers";
import {
	isTradableItem,
	normalizeStacks,
	type TradeStack,
	type TradeTokens,
} from "./stacks";

/** A text with something in it besides spaces. */
function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

function date(value: unknown): string | null {
	const found = text(value);
	return found && !Number.isNaN(Date.parse(found)) ? found : null;
}

export function parseTradeStacks(value: unknown): readonly TradeStack[] {
	return normalizeStacks(
		parsedList(value, (entry) =>
			isRecord(entry) &&
			typeof entry.itemId === "string" &&
			typeof entry.count === "number" &&
			Number.isFinite(entry.count)
				? { count: entry.count, itemId: entry.itemId }
				: null
		)
	);
}

export function parseTradePlayer(value: unknown): TradePlayer | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const displayName = text(value.displayName);
	if (!(id && displayName)) {
		return null;
	}
	return {
		avatarUrl: text(value.avatarUrl),
		displayName,
		id,
		online: value.online === true,
		seasonLevel: nonNegativeInt(value.seasonLevel),
	};
}

const PARTNER_SOURCES: readonly TradePartnerSource[] = [
	"friend",
	"squad",
	"search",
];

export function parseTradePartners(value: unknown): readonly TradePartner[] {
	return parsedList(isRecord(value) ? value.partners : null, (entry) => {
		const player = parseTradePlayer(entry);
		if (!(player && isRecord(entry))) {
			return null;
		}
		return {
			...player,
			source: oneOf(PARTNER_SOURCES, String(entry.source))
				? (entry.source as TradePartnerSource)
				: "search",
		};
	});
}

const OFFER_STATUSES: readonly TradeOfferStatus[] = [
	"accepted",
	"cancelled",
	"countered",
	"declined",
	"expired",
	"failed",
	"open",
];

export function parseTradeOffer(value: unknown): TradeOffer | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const partner = parseTradePlayer(value.partner);
	const createdAt = date(value.createdAt);
	const expiresAt = date(value.expiresAt);
	if (
		!(
			id &&
			partner &&
			createdAt &&
			expiresAt &&
			oneOf(OFFER_STATUSES, String(value.status))
		)
	) {
		return null;
	}
	return {
		closedAt: date(value.closedAt),
		counterOf: text(value.counterOf),
		createdAt,
		expiresAt,
		hash: text(value.hash) ?? "",
		id,
		incoming: value.incoming === true,
		message: (text(value.message) ?? "").slice(0, TRADE_MESSAGE_MAX),
		number: nonNegativeInt(value.number) ?? 0,
		partner,
		status: value.status as TradeOfferStatus,
		theirItems: parseTradeStacks(value.theirItems),
		waitsUntil: date(value.waitsUntil),
		yourItems: parseTradeStacks(value.yourItems),
	};
}

function parseSide(value: unknown): LiveTradeSide {
	const side = isRecord(value) ? value : {};
	const ready = side.ready === true;
	return {
		confirmed: ready && side.confirmed === true,
		items: parseTradeStacks(side.items),
		present: side.present === true,
		ready,
	};
}

const LIVE_STATUSES: readonly LiveTradeStatus[] = [
	"cancelled",
	"complete",
	"expired",
	"failed",
	"open",
	"waiting",
];

export function parseLiveTrade(value: unknown): LiveTrade | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const partner = parseTradePlayer(value.partner);
	const startedAt = date(value.startedAt);
	if (
		!(id && partner && startedAt) ||
		typeof value.rev !== "number" ||
		!oneOf(LIVE_STATUSES, String(value.status))
	) {
		return null;
	}
	return {
		chat: parsedList(value.chat, (entry) => {
			if (!isRecord(entry)) {
				return null;
			}
			const lineId = text(entry.id);
			const line = text(entry.text);
			const at = date(entry.at);
			return lineId && line && at
				? {
						at,
						id: lineId,
						mine: entry.mine === true,
						system: entry.system === true,
						text: line.slice(0, TRADE_CHAT_MAX),
					}
				: null;
		}),
		closedAt: date(value.closedAt),
		id,
		note: text(value.note),
		partner,
		rev: Math.trunc(value.rev),
		startedAt,
		status: value.status as LiveTradeStatus,
		them: parseSide(value.them),
		you: parseSide(value.you),
	};
}

/** Reads GET /api/renown/trades. Null when the answer is not a board. */
export function parseTradeBoard(value: unknown): TradeBoard | null {
	if (!isRecord(value)) {
		return null;
	}
	const playerId = text(value.playerId);
	if (!(playerId && Array.isArray(value.offers))) {
		return null;
	}
	return {
		blockedReason: text(value.blockedReason),
		blocks: parsedList(value.blocks, parseTradePlayer),
		hidesGoods: value.hidesGoods === true,
		historyCut: value.historyCut === true,
		inventory: parseTradeStacks(value.inventory),
		invites: parsedList(value.invites, (entry) => {
			if (!isRecord(entry)) {
				return null;
			}
			const id = text(entry.id);
			const partner = parseTradePlayer(entry.partner);
			const expiresAt = date(entry.expiresAt);
			return id && partner && expiresAt ? { expiresAt, id, partner } : null;
		}),
		liveId: text(value.liveId),
		offers: parsedList(value.offers, parseTradeOffer),
		playerId,
	};
}

/** Reads the token inventory an accepted or finished trade sends back. */
export function parseTradeTokens(value: unknown): TradeTokens | null {
	if (!isRecord(value)) {
		return null;
	}
	const tokens: Record<string, number> = {};
	for (const [key, count] of Object.entries(value)) {
		if (
			typeof count === "number" &&
			Number.isInteger(count) &&
			count > 0 &&
			isTradableItem(`token:${key}`)
		) {
			tokens[key] = count;
		}
	}
	return tokens;
}
