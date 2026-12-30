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
import { steamIdsOfUsers, type StoredUser } from "../staff-users";
import { readFriendIds } from "../steam-friends";
import { driveTrade } from "./drive-trade";
import { freeGoods, tradableOwned } from "./holdings";
import { liveTradesOf } from "./live-trade";
import { tradePlayers } from "./players";
import { markOnline } from "./presence";
import { readTradeRules, whyNoTrades } from "./rules-store";
import { sideOf, tradesOf } from "./trade-model";
import { offerView } from "./views";
import { dropClosedHolds } from "./wallet-trades";

// What the trading post opens with, who a merc can trade with, and what
// another merc has. The board is asked for every few seconds, so which items
// may go at all is kept for half a minute; a hold or a swap looks it up anew.

const CLOSED_KEPT_MS = 30 * 86_400_000;
const OFFERS_SHOWN = 100;
const PARTNERS_SHOWN = 40;
const TRADABLE_KEPT_MS = 30_000;
const TRADABLE_KEPT_MAX = 2000;
const STEAM_ID = /\d{17}/;
const SPECIAL = /[.*+?^${}()|[\]\\]/g;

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

export async function tradeBoard(
	db: Db,
	steamId: string,
	now: Date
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
		markOnline(db, steamId, now),
		dropClosedHolds(db, steamId, now),
	]);
	const live = await liveTradesOf(db, steamId, now);
	const mine = live.filter(
		(trade) => trade.status !== "waiting" || trade.a === steamId
	);
	const liveId =
		(mine.find((trade) => trade.status !== "waiting") ?? mine[0])?._id ?? null;
	const [blockedReason, found, inventory] = await Promise.all([
		whyNoTrades(db, steamId, rules, now),
		trades
			.find({ kind: "offer", members: steamId })
			.sort({ createdAt: -1 })
			.limit(OFFERS_SHOWN)
			.toArray(),
		shownGoods(db, steamId, rules, now, liveId ?? undefined),
	]);
	const offers = found.filter(
		(offer) =>
			offer.closedAt === null ||
			now.getTime() - offer.closedAt.getTime() < CLOSED_KEPT_MS
	);
	const players = await tradePlayers(
		db,
		[...offers, ...live].flatMap((trade) => trade.members),
		now
	);
	return {
		blockedReason,
		inventory,
		invites: live.flatMap((trade) => {
			const partner = players.get(trade.a);
			return trade.status === "waiting" && trade.b === steamId && partner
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
 * also sees what lies in it: a counter offer may ask for it. */
export async function partnerGoods(
	db: Db,
	steamId: string,
	now: Date,
	answering?: { by: string; offerId: string }
): Promise<TradeStack[]> {
	const rules = await readTradeRules(db);
	const answered = answering
		? await tradesOf(db).findOne({
				_id: answering.offerId,
				a: steamId,
				b: answering.by,
				kind: "offer",
				status: "open",
			})
		: null;
	const goods = (
		await shownGoods(db, steamId, rules, now, answered?._id)
	).filter(
		(stack) => stack.itemId !== "bars"
	);
	return rules.bars && rules.dailyBars > 0
		? [{ count: rules.dailyBars, itemId: "bars" }, ...goods]
		: goods;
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
	if (query.length < 2) {
		return [];
	}
	const users = await db
		.collection<StoredUser>("user")
		.find({ name: new RegExp(query.replace(SPECIAL, "\\$&"), "i") })
		.limit(PARTNERS_SHOWN)
		.toArray();
	return [
		...(await steamIdsOfUsers(db, users.map((user) => String(user._id)))).values(),
	];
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
	const players = await tradePlayers(
		db,
		ids.filter((id) => id !== steamId),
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
