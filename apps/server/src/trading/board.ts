import type {
	TradeBoard,
	TradePartner,
	TradePartnerSource,
	TradeRules,
	TradeStack,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { readWallet } from "../bar-store";
import { PARTIES, type StoredParty } from "../party-rules";
import { readFriendIds } from "../steam-friends";
import { driveTrade } from "./drive-trade";
import { freeGoods, tradableOwned } from "./holdings";
import { liveTradesOf } from "./live-trade";
import { tradePlayer, tradePlayers } from "./players";
import { markOnline, seenByName } from "./presence";
import { readTradeRules, whyNoTrades } from "./rules-store";
import { apartFrom, readChoices } from "./trade-choices";
import { sideOf, type StoredTrade, tradesOf } from "./trade-model";
import { signInWait } from "./trade-waits";
import { offerView } from "./views";
import { dropClosedHolds } from "./wallet-trades";

// What the trading post opens with, who a merc can trade with, and what
// another merc has. The board is asked for every few seconds, so which items
// may go at all is kept for half a minute; a hold or a swap looks it up anew.

const CLOSED_KEPT_MS = 30 * 86_400_000;
/** Closed offers on the board. Open ones are all there: each holds goods or
 * waits for an answer. */
const CLOSED_SHOWN = 100;
const PARTNERS_SHOWN = 40;
const TRADABLE_KEPT_MS = 30_000;
const TRADABLE_KEPT_MAX = 2000;
const STEAM_ID = /\d{17}/;

const tradableOf = new Map<
	string,
	{ at: number; ids: ReadonlySet<string>; rev: string }
>();

async function shownGoods(
	db: Db,
	steamId: string,
	rules: TradeRules,
	now: Date,
	/** What this trade holds counts as free: the counter shows it. */
	exceptTrade?: string
): Promise<TradeStack[]> {
	const wallet = await readWallet(db, steamId);
	// A wallet that changed is looked up at once.
	const rev = `${wallet?.tradeRev ?? 0}:${wallet?.owned?.length ?? 0}`;
	const kept = tradableOf.get(steamId);
	const age = now.getTime() - (kept?.at ?? 0);
	let tradable =
		kept && kept.rev === rev && age >= 0 && age < TRADABLE_KEPT_MS
			? kept.ids
			: null;
	if (!tradable) {
		tradable = await tradableOwned(db, steamId, wallet, now);
		if (tradableOf.size > TRADABLE_KEPT_MAX) {
			tradableOf.clear();
		}
		tradableOf.set(steamId, { at: now.getTime(), ids: tradable, rev });
	}
	return await freeGoods(db, steamId, wallet, {
		exceptTrade,
		now,
		rules,
		tradable,
	});
}

/** Every open offer of a merc and the last closed ones, newest first. */
async function boardOffers(
	db: Db,
	steamId: string,
	now: Date
): Promise<{ cut: boolean; offers: StoredTrade[] }> {
	const trades = tradesOf(db);
	// The open ones first: an offer that closes between the two reads is in
	// both, never in neither.
	const open = await trades
		.find({ closedAt: null, kind: "offer", members: steamId })
		.toArray();
	const closed = await trades
		.find({
			closedAt: { $gt: new Date(now.getTime() - CLOSED_KEPT_MS) },
			kind: "offer",
			members: steamId,
		})
		.sort({ closedAt: -1 })
		.limit(CLOSED_SHOWN + 1)
		.toArray();
	const offers = new Map(
		[...open, ...closed.slice(0, CLOSED_SHOWN)].map((offer) => [
			offer._id,
			offer,
		])
	);
	return {
		cut: closed.length > CLOSED_SHOWN,
		offers: [...offers.values()].sort(
			(a, b) => b.createdAt.getTime() - a.createdAt.getTime()
		),
	};
}

export async function tradeBoard(
	db: Db,
	steamId: string,
	now: Date,
	/** When this browser signed in. */
	signedInAt?: unknown
): Promise<TradeBoard> {
	const rules = await readTradeRules(db);
	const trades = tradesOf(db);
	const cut = await trades
		.find({ members: steamId, status: "settling" })
		.toArray();
	for (const trade of cut) {
		await driveTrade(db, trade._id, now);
	}
	await Promise.all([
		markOnline(
			db,
			steamId,
			now,
			async () => (await tradePlayer(db, steamId, now)).displayName
		),
		dropClosedHolds(db, steamId, now),
	]);
	const live = await liveTradesOf(db, steamId, now);
	const mine = live.filter(
		(trade) => trade.status !== "waiting" || trade.a === steamId
	);
	const liveId =
		(mine.find((trade) => trade.status !== "waiting") ?? mine[0])?._id ?? null;
	const [blockedReason, shown, inventory, choices] = await Promise.all([
		whyNoTrades(db, steamId, rules, now),
		boardOffers(db, steamId, now),
		shownGoods(db, steamId, rules, now, liveId ?? undefined),
		readChoices(db, steamId),
	]);
	const { offers } = shown;
	const players = await tradePlayers(
		db,
		[
			...choices.blocked,
			...[...offers, ...live].flatMap((trade) => trade.members),
		],
		now
	);
	return {
		blockedReason: blockedReason ?? signInWait(rules, signedInAt, now),
		blocks: choices.blocked.flatMap((id) => players.get(id) ?? []),
		hidesGoods: choices.hidesGoods,
		historyCut: shown.cut,
		inventory,
		invites: live.flatMap((trade) => {
			const partner = players.get(trade.a);
			return trade.status === "waiting" &&
				trade.b === steamId &&
				!choices.blocked.includes(trade.a) &&
				partner
				? [
						{
							expiresAt: trade.expiresAt.toISOString(),
							id: trade._id,
							partner,
						},
					]
				: [];
		}),
		liveId,
		offers: offers.flatMap((offer) => {
			const side = sideOf(offer, steamId);
			const partner = players.get(side === "a" ? offer.b : offer.a);
			return side && partner ? [offerView(offer, side, partner, now)] : [];
		}),
		playerId: steamId,
	};
}

/** What another merc has to ask for. Nobody sees how many bars a merc has:
 * bars show as the most that can go in a day. Who answers that merc's offer
 * also sees what lies in it: a counter offer may ask for it. A merc can keep
 * the rest private, and it always is between two of whom one blocked the
 * other. */
export async function partnerGoods(
	db: Db,
	by: string,
	steamId: string,
	now: Date,
	offerId?: string
): Promise<{ hidden: boolean; items: TradeStack[] }> {
	const [rules, choices, apart, answered] = await Promise.all([
		readTradeRules(db),
		readChoices(db, steamId),
		apartFrom(db, by, [steamId]),
		offerId
			? tradesOf(db).findOne({
					_id: offerId,
					a: steamId,
					b: by,
					kind: "offer",
					status: "open",
				})
			: null,
	]);
	const hidden = choices.hidesGoods || apart.has(steamId);
	const goods = (
		hidden
			? (answered?.aGives ?? [])
			: await shownGoods(db, steamId, rules, now, answered?._id)
	).filter((stack) => stack.itemId !== "bars");
	return {
		hidden,
		items:
			rules.bars && rules.dailyBars > 0
				? [{ count: rules.dailyBars, itemId: "bars" }, ...goods]
				: goods,
	};
}

/** The Steam ids among these with an account on Renown. */
async function onRenown(
	db: Db,
	steamIds: readonly string[]
): Promise<string[]> {
	const accounts = await db
		.collection<{ accountId: string; providerId: string }>("account")
		.find({ accountId: { $in: [...steamIds] }, providerId: "steam" })
		.toArray();
	return accounts.map((account) => account.accountId);
}

async function squadOf(db: Db, steamId: string, now: Date): Promise<string[]> {
	const party = await db
		.collection<StoredParty>(PARTIES)
		.findOne({ memberIds: steamId });
	return party && party.expiresAt.getTime() > now.getTime()
		? party.members.map((member) => member.steamId)
		: [];
}

async function searched(db: Db, query: string): Promise<string[]> {
	const id = STEAM_ID.exec(query)?.[0];
	if (id) {
		return await onRenown(db, [id]);
	}
	return query.length < 2 ? [] : await seenByName(db, query, PARTNERS_SHOWN);
}

/** Mercs to trade with: the squad and Steam friends, or what a search finds. */
export async function tradePartners(
	db: Db,
	steamId: string,
	query: string,
	now: Date
): Promise<TradePartner[]> {
	const [squad, friends] = await Promise.all([
		squadOf(db, steamId, now),
		readFriendIds(steamId, now.getTime()).then(({ ids }) => new Set(ids)),
	]);
	const inSquad = new Set(squad);
	const sourceOf = (id: string): TradePartnerSource => {
		if (inSquad.has(id)) {
			return "squad";
		}
		return friends.has(id) ? "friend" : "search";
	};
	const ids = query
		? await searched(db, query)
		: await onRenown(db, [...inSquad, ...friends]);
	const apart = await apartFrom(db, steamId, ids);
	const players = await tradePlayers(
		db,
		ids.filter((id) => id !== steamId && !apart.has(id)),
		now
	);
	return [...players.values()]
		.map((player) => ({ ...player, source: sourceOf(player.id) }))
		.sort(
			(a, b) =>
				Number(b.online) - Number(a.online) ||
				Number(b.source === "squad") - Number(a.source === "squad") ||
				a.displayName.localeCompare(b.displayName)
		)
		.slice(0, PARTNERS_SHOWN);
}
