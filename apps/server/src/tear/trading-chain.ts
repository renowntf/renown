import { DEFAULT_TRADE_RULES } from "@renown/game-data";

import { wrongWithTrade } from "./trading-books";
import { inTurns, killedAt, startApi, writesOf } from "./trading-processes";
import {
	accept,
	ADMIN_PAIR,
	AFTER,
	BEFORE,
	db,
	HAT,
	offer,
	passOn,
	seedPair,
	takeBack,
	tradeOf,
} from "./trading-stage";

// A chain of trades taken back on a real MongoDB, with real API processes
// (trading-api.ts). A swaps with B, then B gives A's old item back to A in a
// second trade. Run by run.ts, or by itself with TEAR_MONGO_URL set:
//
//   1. the second trade is taken back, once for every write that makes, the
//      API killed right before that write. Until that is finished, the first
//      one is refused;
//   2. the first is then taken back by two API processes at once, one of them
//      killed on the way.
//
// After each of them everybody has what they should, once, and every book
// agrees (trading-books.ts). Example data only.

const { sweepTrades } = await import("../trading/sweep");

const wrong: string[] = [];
let nextPair = 0;

/** What each has after both trades: A has the item back, and all else stays
 * swapped. */
const PASSED = {
	a: { ...AFTER.a, items: [...AFTER.a.items, HAT.id] },
	b: { ...AFTER.b, items: [] },
};

async function newPairs(count: number): Promise<number[]> {
	const pairs = Array.from({ length: count }, () => nextPair++);
	await inTurns(pairs, async (pair) => {
		await seedPair(pair);
		await offer(pair);
		const { status } = await accept(pair);
		if (status !== 200) {
			throw new Error(`Pair ${pair} accepts: ${status}`);
		}
		await passOn(pair);
		wrong.push(...(await wrongWithTrade(pair, "accepted", PASSED, "b")));
	});
	return pairs;
}

async function sweep(): Promise<void> {
	const failed = await sweepTrades(db, new Date());
	if (failed > 0) {
		wrong.push(`${failed} trades could not be finished`);
	}
}

async function expectRefused(pair: number, when: string): Promise<void> {
	const { data, status } = await takeBack(pair);
	const { reversal } = await tradeOf(pair);
	if (status < 400 || status >= 500 || reversal) {
		wrong.push(
			`pair ${pair}, the first trade ${when}: ${status} ${JSON.stringify(data.error)}`
		);
	}
}

await seedPair(ADMIN_PAIR);
// An item just traded for can be traded on at once here.
await db
	.collection<{ _id: string } & Record<string, unknown>>("renown_trade_rules")
	.replaceOne(
		{ _id: "rules" },
		{ rev: 0, rules: { ...DEFAULT_TRADE_RULES, waitHours: 0 } },
		{ upsert: true }
	);

// 1. The second trade, killed at every write ----------------------------------

const [plain = 0] = await newPairs(1);
await expectRefused(plain, "before the second is back");
const writes = await writesOf("back-b", plain);
wrong.push(...(await wrongWithTrade(plain, "accepted", AFTER, "b")));

const pairs = await newPairs(writes);
let half = 0;
await inTurns(pairs, async (pair, index) => {
	wrong.push(...(await killedAt("back-b", pair, index + 1)));
	const { reversal } = await tradeOf(pair, "b");
	half += reversal?.state === "running" ? 1 : 0;
	await expectRefused(pair, `with the second killed at write ${index + 1}`);
});
if (half === 0) {
	wrong.push("No second trade was half taken back");
}
await sweep();
for (const pair of pairs) {
	// One that was killed before it began is asked for again.
	const { status } = await takeBack(pair, "b");
	if (status !== 200) {
		wrong.push(`pair ${pair}, the second trade again: ${status}`);
	}
	wrong.push(...(await wrongWithTrade(pair, "accepted", AFTER, "b")));
}

// 2. The first trade, by two at once -----------------------------------------

const firstWrites = await writesOf("back", plain);
await inTurns(pairs, async (pair, index) => {
	const nth = 1 + (index % firstWrites);
	// The other one may do its work before it comes to that write.
	const apis = [startApi("back", pair, 0), startApi("back", pair, nth)];
	await Promise.all(apis.map((api) => new Response(api.stdout).text()));
	await Promise.all(apis.map((api) => api.exited));
});
await sweep();
for (const pair of [plain, ...pairs]) {
	const { status } = await takeBack(pair);
	if (status !== 200) {
		wrong.push(`pair ${pair}, the first trade again: ${status}`);
	}
	wrong.push(...(await wrongWithTrade(pair, "accepted", BEFORE)));
	wrong.push(...(await wrongWithTrade(pair, "accepted", BEFORE, "b")));
}

if (wrong.length > 0) {
	console.error(`chain: ${wrong.length} wrong\n${wrong.join("\n")}`);
	process.exit(1);
}
console.log(
	`chain: ${pairs.length + 1} chains of two trades taken back, ${half} of them stopped half way, and everybody has what they should`
);
process.exit(0);
