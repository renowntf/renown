import { createHmac } from "node:crypto";
import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	isTradableCosmetic,
	ROBOT_HEAD_KINDS,
	tradeHeadOf,
	tradeItemOf,
} from "@renown/game-data";
import { ObjectId } from "mongodb";

// The mercs of the trading try (trading-kill.ts) and their requests: real
// accounts and sessions in the test database, real routes, trading switched
// on for staff only. Example data only.

process.env.RENOWN_TRADING = "staff";
const { call, db, ORIGIN } = await import("./boot");
const { creditBars } = await import("../bar-store");
const { setTradingOpen } = await import("../trading/trading-open");

// As the server does when it starts (index.ts).
setTradingOpen(true, true);

export { db };

const DAY_MS = 86_400_000;
const TRADES = "/api/renown/trades/offers";
const FIRST_STEAM_ID = 76_561_198_000_100_000n;
/** The bars each merc starts with. */
export const START_BARS = 400;

/** Two mercs who trade with each other, by the number of their pair. */
export type Side = "a" | "b";
export const steamIdOf = (pair: number, side: Side): string =>
	String(FIRST_STEAM_ID + BigInt(pair * 2 + (side === "a" ? 0 : 1)));
const tokenOf = (pair: number, side: Side) => `trading-try-${pair}-${side}`;

export function barsOf({ source }: CosmeticItem): number {
	return source.kind === "bars" ? source.bars : 0;
}

const cheap = COSMETIC_CATALOG.filter(
	(item) =>
		isTradableCosmetic(item) &&
		barsOf(item) > 0 &&
		!(item.consumable || item.requires)
).sort((one, two) => barsOf(one) - barsOf(two));

function sold(index: number): CosmeticItem {
	const item = cheap[index];
	if (!item) {
		throw new Error("The Store sells too little");
	}
	return item;
}
/** What A buys and trades, what B does, and what either can buy later. */
export const HAT = sold(0);
export const FRAME = sold(1);
export const THIRD = sold(2);

function headOf(size: string): string {
	const kind = ROBOT_HEAD_KINDS.find((entry) => entry.size === size);
	if (!kind) {
		throw new Error(`No ${size} heads`);
	}
	return kind.id;
}
const HEAD = headOf("robot");
const BIG = headOf("giant");

const A_GIVES = [
	{ count: 20, itemId: "bars" },
	{ count: 1, itemId: tradeItemOf(HAT.id) },
	{ count: 2, itemId: tradeHeadOf(HEAD) },
];
const B_GIVES = [
	{ count: 5, itemId: "bars" },
	{ count: 1, itemId: tradeItemOf(FRAME.id) },
	{ count: 1, itemId: tradeHeadOf(BIG) },
];

export interface Holdings {
	bars: number;
	heads: Record<string, number>;
	items: string[];
}

/** What each has once the first purchases are made, and after the swap. */
export const BEFORE: Record<Side, Holdings> = {
	a: { bars: START_BARS - barsOf(HAT), heads: { [HEAD]: 5 }, items: [HAT.id] },
	b: {
		bars: START_BARS - barsOf(FRAME),
		heads: { [BIG]: 2 },
		items: [FRAME.id],
	},
};
export const AFTER: Record<Side, Holdings> = {
	a: {
		bars: BEFORE.a.bars - 15,
		heads: { [BIG]: 1, [HEAD]: 3 },
		items: [FRAME.id],
	},
	b: {
		bars: BEFORE.b.bars + 15,
		heads: { [BIG]: 1, [HEAD]: 2 },
		items: [HAT.id],
	},
};

// Requests --------------------------------------------------------------------

/** The session cookie as Better Auth signs it. */
function cookieOf(token: string): string {
	const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
		.update(token)
		.digest("base64");
	return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

const post = (pair: number, side: Side, path: string, body: unknown) =>
	call("POST", path, body, {
		cookie: cookieOf(tokenOf(pair, side)),
		origin: ORIGIN,
	});

/** A purchase in the Store, over the API. */
export const buy = (pair: number, side: Side, { id }: CosmeticItem) =>
	post(pair, side, "/api/renown/cosmetics/buy", { itemId: id });

/** The backpack page is opened, which also finishes what a crash left open. */
export async function openBackpack(pair: number, side: Side): Promise<void> {
	const { status } = await call("GET", "/api/renown/cosmetics/me", undefined, {
		cookie: cookieOf(tokenOf(pair, side)),
	});
	if (status !== 200) {
		throw new Error(`Backpack ${pair} ${side}: ${status}`);
	}
}

/** A's offer to B, over the API. */
export async function offer(pair: number): Promise<void> {
	const { data, status } = await post(pair, "a", TRADES, {
		get: B_GIVES,
		give: A_GIVES,
		key: `trading-try-${pair}`,
		to: steamIdOf(pair, "b"),
	});
	if (status !== 200) {
		throw new Error(`Offer ${pair}: ${status} ${JSON.stringify(data)}`);
	}
}

/** The one trade of a pair, as it is stored. */
export async function tradeOf(pair: number) {
	const { tradesOf } = await import("../trading/trade-model");
	const trade = await tradesOf(db).findOne({ a: steamIdOf(pair, "a") });
	if (!trade) {
		throw new Error(`Pair ${pair} has no trade`);
	}
	return trade;
}

/** B accepts the offer, over the API. */
export async function accept(pair: number) {
	const { _id, hash } = await tradeOf(pair);
	return await post(pair, "b", `${TRADES}/${_id}/accept`, { hash });
}

// Mercs -----------------------------------------------------------------------

async function seedMerc(pair: number, side: Side): Promise<void> {
	const steamId = steamIdOf(pair, side);
	const userId = new ObjectId();
	const now = new Date();
	const old = new Date(now.getTime() - 30 * DAY_MS);
	const signedIn = new Date(now.getTime() - 2 * DAY_MS);
	const name = `Example ${side.toUpperCase()} ${pair}`;
	await db.collection("user").insertOne({
		_id: userId,
		createdAt: old,
		email: `${steamId}@example.test`,
		emailVerified: true,
		name,
		role: side === "a" ? "admin" : "mod",
		updatedAt: old,
	});
	await db.collection("account").insertOne({
		accountId: steamId,
		createdAt: old,
		providerId: "steam",
		updatedAt: old,
		userId,
	});
	await db.collection("session").insertOne({
		createdAt: signedIn,
		// Far enough away that no request renews it.
		expiresAt: new Date(now.getTime() + 7 * DAY_MS),
		secondStepAt: now,
		token: tokenOf(pair, side),
		updatedAt: signedIn,
		userId,
	});
	await db.collection("renown_run_sessions").insertMany(
		[1, 2, 3].map((run) => ({
			completed: true,
			runId: `try-${pair}-${side}-${run}`,
			serverId: "teufort-01",
			steamId,
		}))
	);
	await db
		.collection<{ _id: string } & Record<string, unknown>>(
			"renown_head_backpacks"
		)
		.insertOne({
			_id: steamId,
			banked: [],
			collected: 0,
			createdAt: old,
			meltedBars: 0,
			stacks: Object.entries(BEFORE[side].heads).map(([headId, count]) => ({
				count,
				headId,
			})),
			steamId,
			updatedAt: old,
			version: 0,
		});
	if (!(await creditBars(db, steamId, START_BARS, "Example", "try:start"))) {
		throw new Error(`No bars for ${steamId}`);
	}
}

/** Two mercs who may trade, each with an item from the Store. */
export async function seedPair(pair: number): Promise<void> {
	await Promise.all([seedMerc(pair, "a"), seedMerc(pair, "b")]);
	for (const [side, item] of [
		["a", HAT],
		["b", FRAME],
	] as const) {
		const { data, status } = await buy(pair, side, item);
		if (status !== 200) {
			throw new Error(`Purchase ${pair}: ${status} ${JSON.stringify(data)}`);
		}
	}
}
