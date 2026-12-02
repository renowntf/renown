// Trading: what two mercs may swap, and the shapes the API answers with.
//
// Two ways to trade, as on Steam:
//   - a trade offer: sent now, answered whenever (accept, decline, counter);
//   - a live trade: both mercs at the counter, each fills a side, both ready
//     up, both confirm.
//
// The rules here are pure, so the API and the site decide the same way. The
// API is the only one that moves items: the site only asks.

import { TF_CLASS_IDS } from "./live-match";

/** An open offer lapses after this many days, as Steam's do. */
export const TRADE_OFFER_DAYS = 14;
/** Different items on one side of a trade. */
export const TRADE_MAX_STACKS = 16;
export const TRADE_MESSAGE_MAX = 140;
export const TRADE_CHAT_MAX = 200;
/** After the other side changes, Ready stays locked this long, so nobody can
 * swap an item in the instant before you agree. */
export const TRADE_READY_LOCK_MS = 3000;
/** A live invite nobody answers. */
export const LIVE_TRADE_INVITE_SECONDS = 90;
/** A live trade nobody touches. */
export const LIVE_TRADE_IDLE_MINUTES = 10;

const TOKEN_KINDS = ["class", "weapon"] as const;
const TOKEN_TIER_IDS = ["freelance", "mercenary", "commando", "elite"] as const;
const WEAPON_SLOTS = ["primary", "secondary", "melee"] as const;

export type TradeTokenKind = (typeof TOKEN_KINDS)[number];
export type TradeTokenTier = (typeof TOKEN_TIER_IDS)[number];

/** Some number of one item. Tokens stack, so a side lists stacks. */
export interface TradeStack {
	count: number;
	/** `token:<kind>:<tier>:<class or slot>`, e.g. `token:class:elite:medic`. */
	itemId: string;
}

/** A token inventory as the profile holds it: `class:freelance:soldier`. */
export type TradeTokens = Readonly<Record<string, number>>;

export interface TradeTokenItem {
	/** The class or the weapon slot. */
	identity: string;
	kind: TradeTokenKind;
	tier: TradeTokenTier;
	/** The key in the profile's token inventory. */
	tokenKey: string;
}

function includes<T extends string>(
	list: readonly T[],
	value: string
): value is T {
	return (list as readonly string[]).includes(value);
}

/** Reads a trade item id. Null for anything that is not a tradable item. */
export function parseTradeItemId(itemId: string): TradeTokenItem | null {
	const [prefix, kind = "", tier = "", identity = "", extra] =
		itemId.split(":");
	if (
		prefix !== "token" ||
		extra !== undefined ||
		!includes(TOKEN_KINDS, kind) ||
		!includes(TOKEN_TIER_IDS, tier)
	) {
		return null;
	}
	const known =
		kind === "class"
			? includes(TF_CLASS_IDS, identity)
			: includes(WEAPON_SLOTS, identity);
	return known
		? { identity, kind, tier, tokenKey: `${kind}:${tier}:${identity}` }
		: null;
}

/**
 * Tokens are the only items that trade today. Medals, grades, badges, titles,
 * spell tokens and weapon imprints are earned by one merc and stay with them.
 */
export function isTradableItem(itemId: string): boolean {
	return parseTradeItemId(itemId) !== null;
}

function stackOrder(itemId: string): number {
	const item = parseTradeItemId(itemId);
	if (!item) {
		return 0;
	}
	const identities: readonly string[] =
		item.kind === "class" ? TF_CLASS_IDS : WEAPON_SLOTS;
	// Best tier first, then classes before weapons, in TF2's class order.
	return (
		TOKEN_TIER_IDS.indexOf(item.tier) * -1000 +
		TOKEN_KINDS.indexOf(item.kind) * 100 +
		identities.indexOf(item.identity)
	);
}

/** Merges repeats, drops empty and unknown stacks, and puts them in order. */
export function normalizeStacks(
	stacks: readonly TradeStack[]
): readonly TradeStack[] {
	const totals = new Map<string, number>();
	for (const stack of stacks) {
		const count = Math.trunc(stack.count);
		if (count > 0 && isTradableItem(stack.itemId)) {
			totals.set(stack.itemId, (totals.get(stack.itemId) ?? 0) + count);
		}
	}
	return [...totals]
		.map(([itemId, count]) => ({ count, itemId }))
		.sort((a, b) => stackOrder(a.itemId) - stackOrder(b.itemId));
}

/** Everything in a token inventory that can be traded. */
export function tradableStacks(tokens: TradeTokens): readonly TradeStack[] {
	return normalizeStacks(
		Object.entries(tokens).map(([key, count]) => ({
			count,
			itemId: `token:${key}`,
		}))
	);
}

export function stackTotal(stacks: readonly TradeStack[]): number {
	return stacks.reduce((total, stack) => total + stack.count, 0);
}

export function sameStacks(
	a: readonly TradeStack[],
	b: readonly TradeStack[]
): boolean {
	const left = normalizeStacks(a);
	const right = normalizeStacks(b);
	return (
		left.length === right.length &&
		left.every(
			(stack, index) =>
				stack.itemId === right[index]?.itemId &&
				stack.count === right[index]?.count
		)
	);
}

export type TradeSideProblem = "not-held" | "not-tradable" | "too-many";

/** Why a merc cannot put these stacks on their side, or null when they can. */
export function checkTradeSide(
	stacks: readonly TradeStack[],
	tokens: TradeTokens
): TradeSideProblem | null {
	const totals = new Map<string, number>();
	for (const stack of stacks) {
		const item = parseTradeItemId(stack.itemId);
		if (!(item && Number.isInteger(stack.count)) || stack.count < 1) {
			return "not-tradable";
		}
		totals.set(item.tokenKey, (totals.get(item.tokenKey) ?? 0) + stack.count);
	}
	if (totals.size > TRADE_MAX_STACKS) {
		return "too-many";
	}
	for (const [key, count] of totals) {
		if ((tokens[key] ?? 0) < count) {
			return "not-held";
		}
	}
	return null;
}

function move(
	from: Record<string, number>,
	to: Record<string, number>,
	stacks: readonly TradeStack[]
) {
	for (const stack of stacks) {
		const key = parseTradeItemId(stack.itemId)?.tokenKey;
		if (!key) {
			continue;
		}
		const left = (from[key] ?? 0) - stack.count;
		if (left > 0) {
			from[key] = left;
		} else {
			delete from[key];
		}
		to[key] = (to[key] ?? 0) + stack.count;
	}
}

/**
 * Both inventories after the swap, or null when either side no longer holds
 * what it promised. The API runs this inside one transaction, so a token can
 * never be handed over twice.
 */
export function settleTrade(
	first: TradeTokens,
	second: TradeTokens,
	firstGives: readonly TradeStack[],
	secondGives: readonly TradeStack[]
): { first: TradeTokens; second: TradeTokens } | null {
	if (
		checkTradeSide(firstGives, first) !== null ||
		checkTradeSide(secondGives, second) !== null ||
		firstGives.length + secondGives.length === 0
	) {
		return null;
	}
	const a = { ...first };
	const b = { ...second };
	move(a, b, firstGives);
	move(b, a, secondGives);
	return { first: a, second: b };
}

// ---------- What the API answers with ----------

/** Another merc, as the trading post shows them. */
export interface TradePlayer {
	avatarUrl: string | null;
	displayName: string;
	id: string;
	/** On the site in the last minute or so, or in a match. */
	online: boolean;
	seasonLevel: number | null;
}

/** Where a merc you can trade with comes from. */
export type TradePartnerSource = "friend" | "search" | "squad";

export interface TradePartner extends TradePlayer {
	source: TradePartnerSource;
}

export type TradeOfferStatus =
	| "accepted"
	| "cancelled"
	| "countered"
	| "declined"
	| "expired"
	/** Accepted, but one side no longer held its items. Nothing moved. */
	| "failed"
	| "open";

/** One trade offer, told from the side of the merc who asks for it. */
export interface TradeOffer {
	closedAt: string | null;
	/** The offer this one answers, when it is a counter offer. */
	counterOf: string | null;
	createdAt: string;
	expiresAt: string;
	id: string;
	/** True when the other merc sent it to you. */
	incoming: boolean;
	message: string;
	/** Counts up for every offer made on Renown: "Offer No. 0042". */
	number: number;
	partner: TradePlayer;
	status: TradeOfferStatus;
	/** What the other merc hands over. */
	theirItems: readonly TradeStack[];
	/** What you hand over. */
	yourItems: readonly TradeStack[];
}

export interface LiveTradeSide {
	/** Pressed Make trade. Only possible while both sides are ready. */
	confirmed: boolean;
	items: readonly TradeStack[];
	/** At the counter right now. */
	present: boolean;
	ready: boolean;
}

export interface LiveTradeLine {
	at: string;
	id: string;
	mine: boolean;
	/** A line the counter wrote: "Example Heavy added 2 tokens". */
	system: boolean;
	text: string;
}

export type LiveTradeStatus =
	| "cancelled"
	| "complete"
	| "expired"
	| "failed"
	/** Both mercs are at the counter. */
	| "open"
	/** The other merc has not answered the invite yet. */
	| "waiting";

/** A live trade, told from your side. */
export interface LiveTrade {
	chat: readonly LiveTradeLine[];
	closedAt: string | null;
	id: string;
	/** Why it ended, in words for the player. */
	note: string | null;
	partner: TradePlayer;
	/** Goes up with every change. Ready and Make trade name the revision the
	 * merc saw, and are refused when it is no longer the latest. */
	rev: number;
	startedAt: string;
	status: LiveTradeStatus;
	them: LiveTradeSide;
	you: LiveTradeSide;
}

export interface LiveTradeInvite {
	expiresAt: string;
	id: string;
	partner: TradePlayer;
}

/** GET /api/renown/trades: everything the trading post opens with. */
export interface TradeBoard {
	/** Why this merc cannot trade yet, in words for the player. */
	blockedReason: string | null;
	/** What you hold that can be traded. */
	inventory: readonly TradeStack[];
	/** Live trades you are invited to. */
	invites: readonly LiveTradeInvite[];
	/** A live trade you are in. */
	liveId: string | null;
	/** Open offers and the closed ones of the last 30 days, newest first. */
	offers: readonly TradeOffer[];
	/** Your id: the end of your trade link. */
	playerId: string;
}

// ---------- Reading the answers ----------

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

function date(value: unknown): string | null {
	const found = text(value);
	return found && !Number.isNaN(Date.parse(found)) ? found : null;
}

function list<T>(value: unknown, parse: (entry: unknown) => T | null): T[] {
	return Array.isArray(value)
		? value.flatMap((entry) => {
				const parsed = parse(entry);
				return parsed === null ? [] : [parsed];
			})
		: [];
}

export function parseTradeStacks(value: unknown): readonly TradeStack[] {
	return normalizeStacks(
		list(value, (entry) =>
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
		seasonLevel:
			typeof value.seasonLevel === "number" &&
			Number.isFinite(value.seasonLevel)
				? Math.max(0, Math.trunc(value.seasonLevel))
				: null,
	};
}

const PARTNER_SOURCES: readonly TradePartnerSource[] = [
	"friend",
	"squad",
	"search",
];

export function parseTradePartners(value: unknown): readonly TradePartner[] {
	return list(isRecord(value) ? value.partners : null, (entry) => {
		const player = parseTradePlayer(entry);
		if (!(player && isRecord(entry))) {
			return null;
		}
		return {
			...player,
			source: includes(PARTNER_SOURCES, String(entry.source))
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
			includes(OFFER_STATUSES, String(value.status))
		)
	) {
		return null;
	}
	return {
		closedAt: date(value.closedAt),
		counterOf: text(value.counterOf),
		createdAt,
		expiresAt,
		id,
		incoming: value.incoming === true,
		message: (text(value.message) ?? "").slice(0, TRADE_MESSAGE_MAX),
		number:
			typeof value.number === "number" && Number.isFinite(value.number)
				? Math.max(0, Math.trunc(value.number))
				: 0,
		partner,
		status: value.status as TradeOfferStatus,
		theirItems: parseTradeStacks(value.theirItems),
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
		!includes(LIVE_STATUSES, String(value.status))
	) {
		return null;
	}
	return {
		chat: list(value.chat, (entry) => {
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
		inventory: parseTradeStacks(value.inventory),
		invites: list(value.invites, (entry) => {
			if (!isRecord(entry)) {
				return null;
			}
			const id = text(entry.id);
			const partner = parseTradePlayer(entry.partner);
			const expiresAt = date(entry.expiresAt);
			return id && partner && expiresAt ? { expiresAt, id, partner } : null;
		}),
		liveId: text(value.liveId),
		offers: list(value.offers, parseTradeOffer),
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
