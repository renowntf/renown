import { sleep } from "bun";

import type { StoredWallet } from "../bar-store";
import { plus, wrongWith, wrongWithTrade } from "./trading-books";
import { inTurns, killedAt, writesOf } from "./trading-processes";
import {
	type Answer,
	ask,
	atCounter,
	go,
	leaveCounter,
	makeTrade,
	type Server,
	SERVERS,
	sendOffer,
	startServers,
	stopServers,
} from "./trading-servers";
import {
	ADMIN_PAIR,
	AFTER,
	BEFORE,
	barsOf,
	db,
	HAT,
	offerOf,
	type Side,
	seedPair,
	steamIdOf,
	THIRD,
	tradeOf,
} from "./trading-stage";

// The stop of trading, rehearsed on a real MongoDB with two whole API servers
// (trading-servers.ts), step by step as docs/internal/trading.mdx says under
// "Turning it on and off". Run by run.ts, or by itself with TEAR_MONGO_URL
// set:
//
//   on:   staff try it, then it opens for everybody;
//   stop: 1. an admin turns off all three kinds, with offers open, mercs at
//            the counter, bars held and swaps cut short in the middle;
//         2. trades are taken back;
//         3. RENOWN_TRADING=off, with trades half taken back;
//   on again.
//
// After each step everybody has what they should, once, and the wallets, the
// bar ledger, the backpacks and the history agree (trading-books.ts).
// Example data only.

// For the processes of trading-processes.ts: these mercs are no staff.
process.env.TRADING_TRY = "on";

const TRADES = "/api/renown/trades";
const ADMIN = "/api/renown/admin/trades";
const ADMIN_MERC = [ADMIN_PAIR, "a"] as const;
/** Trades that are made first and taken back halfway. */
const TAKEN_BACK = 24;
/** Swaps cut short in the middle right before the stop. */
const CUT_SHORT = 4;
/** Two rounds of the sweep, and some room. */
const ROUND_WAIT_MS = 150_000;
const ROUND_PAUSE_MS = 1000;
const MERCS = { a: "user", b: "user" } as const;

const wrong: string[] = [];
let nextPair = 0;

function expect(what: string, isRight: boolean): void {
	if (!isRight) {
		wrong.push(what);
	}
}
function expectStatus(what: string, answer: Answer, status: number): void {
	expect(
		`${what}: ${answer.status} ${JSON.stringify(answer.data.error)}, not ${status}`,
		answer.status === status
	);
}

const merc = (pair: number, side: Side) => [pair, side] as const;
const press = (server: Server, pair: number, side: Side, step: string) =>
	tradeOf(pair).then(({ _id, hash }) =>
		ask(server, merc(pair, side), `${TRADES}/offers/${_id}/${step}`, { hash })
	);
const shop = (server: Server, pair: number, side: Side) =>
	ask(server, merc(pair, side), "/api/renown/cosmetics/buy", {
		itemId: THIRD.id,
	});

/** The trades something of this merc is held for, as the wallet says it. */
async function heldFor(pair: number, side: Side): Promise<string[]> {
	const wallet = await db
		.collection<StoredWallet>("renown_cosmetics")
		.findOne({ _id: steamIdOf(pair, side) });
	return (wallet?.holds ?? []).map(({ trade }) => trade);
}
async function expectHeld(pair: number, isHeld: boolean): Promise<void> {
	const { _id } = await tradeOf(pair);
	const held = (await heldFor(pair, "a")).includes(_id);
	expect(
		`pair ${pair}: A's side is ${held ? "" : "not "}held`,
		held === isHeld
	);
}

/** New pairs of mercs, each with an offer from A to B unless told not to. */
async function newPairs(
	count: number,
	{ bars, offers = true }: { bars?: number; offers?: boolean } = {}
): Promise<number[]> {
	const pairs = Array.from({ length: count }, () => nextPair++);
	await inTurns(pairs, async (pair) => {
		await seedPair(pair, { bars, roles: MERCS });
		if (offers) {
			expectStatus(
				`pair ${pair} offers`,
				await sendOffer(0, pair, offerOf(pair)),
				200
			);
		}
	});
	return pairs;
}

const kindsOf = (are: boolean) => ({ bars: are, heads: are, items: are });

/** What an admin saves on /admin/players/trades. */
async function saveKinds(are: boolean): Promise<void> {
	const { rules } = await go(0, ADMIN_MERC, ADMIN);
	await go(0, ADMIN_MERC, `${ADMIN}/rules`, {
		...(rules as Record<string, unknown>),
		...kindsOf(are),
		from: rules,
	});
}

const onTheWay = () =>
	db.collection("renown_trades").countDocuments({
		$or: [{ status: "settling" }, { "reversal.state": "running" }],
	});

/** Waits until the servers' own rounds have finished every swap. */
async function roundsFinish(): Promise<void> {
	const end = Date.now() + ROUND_WAIT_MS;
	while ((await onTheWay()) > 0) {
		if (Date.now() > end) {
			wrong.push(`${await onTheWay()} swaps were not finished`);
			return;
		}
		await sleep(ROUND_PAUSE_MS);
	}
}

/** Everybody of these pairs has this, and no trade of theirs went through or
 * all did. */
async function expectAll(
	pairs: readonly number[],
	status: "accepted" | "open",
	should: typeof BEFORE
): Promise<void> {
	for (const pair of pairs) {
		wrong.push(...(await wrongWithTrade(pair, status, should)));
	}
}
async function expectBoth(pair: number, should: typeof BEFORE): Promise<void> {
	wrong.push(...(await wrongWith(pair, "a", should.a)));
	wrong.push(...(await wrongWith(pair, "b", should.b)));
}

// Turning it on --------------------------------------------------------------------

await startServers("staff");
await seedPair(ADMIN_PAIR);
const [visitor = 0] = await newPairs(1, { offers: false });
for (const server of SERVERS) {
	expectStatus(
		"A merc's trading post while staff try it",
		await ask(server, merc(visitor, "a"), TRADES),
		404
	);
}
expectStatus(
	"A merc's purchase while staff try it",
	await shop(1, visitor, "b"),
	200
);
expectStatus(
	"An offer of staff",
	await sendOffer(0, ADMIN_PAIR, offerOf(ADMIN_PAIR)),
	200
);
expectStatus(
	"Accepted by staff",
	await press(1, ADMIN_PAIR, "b", "accept"),
	200
);
await expectAll([ADMIN_PAIR], "accepted", AFTER);

await startServers("on");

// What is going on when the stop comes -----------------------------------------------

/** The bars with which A can buy THIRD, but not while 20 are in an offer. */
const TIGHT = { bars: barsOf(HAT) + barsOf(THIRD) + 19 };
const TIGHT_BEFORE = {
	a: { ...BEFORE.a, bars: barsOf(THIRD) + 19 },
	b: BEFORE.b,
};
const TIGHT_SPENT = { a: plus(TIGHT_BEFORE.a, THIRD), b: BEFORE.b };

const [cancelled = 0, declined = 0, spent = 0] = await newPairs(3, TIGHT);
const [kept = 0, plain = 0] = await newPairs(2);
const done = await newPairs(TAKEN_BACK + 2);
await inTurns(done, async (pair) => {
	expectStatus(
		`pair ${pair} accepts`,
		await press(1, pair, "b", "accept"),
		200
	);
});
await expectAll(done, "accepted", AFTER);

const writes = await writesOf("accept", plain);
const cut = await newPairs(writes);
await inTurns(cut, async (pair, index) => {
	wrong.push(...(await killedAt("accept", pair, index + 1)));
});
const [ready = 0, confirmed = 0] = await newPairs(2, { offers: false });
const [atReady, atConfirmed] = await Promise.all([
	atCounter(ready),
	atCounter(confirmed),
]);
expectStatus(
	"A presses Make trade first",
	await makeTrade(0, merc(confirmed, "a"), atConfirmed),
	200
);
// The servers' rounds may have finished every one of these by now, so the
// last ones are cut short right before the stop.
let middle = 0;
for (let tries = 0; middle === 0 && tries < 3; tries += 1) {
	const last = await newPairs(CUT_SHORT);
	cut.push(...last);
	await inTurns(last, async (pair, index) => {
		const nth = Math.floor((writes * (index + 1)) / (CUT_SHORT + 1));
		wrong.push(...(await killedAt("accept", pair, nth)));
	});
	middle = await onTheWay();
}
expect("No swap was in the middle when the stop came", middle > 0);

// Stop, step 1: all three kinds off ----------------------------------------------------

await saveKinds(false);
const agreed = new Map<number, boolean>();
for (const pair of cut) {
	agreed.set(pair, (await tradeOf(pair)).status !== "open");
}
const [late = 0] = await newPairs(1, { offers: false });

/** Nothing new starts on either server, and nothing is accepted. */
async function expectRefused(when: string): Promise<void> {
	for (const server of SERVERS) {
		for (const [what, answer] of [
			["a new offer", await sendOffer(server, late, offerOf(late))],
			["an accept", await press(server, kept, "b", "accept")],
			[
				"an invite to the counter",
				await ask(server, merc(late, "a"), `${TRADES}/live`, {
					with: steamIdOf(late, "b"),
				}),
			],
		] as const) {
			expectStatus(`${when}, ${what} on server ${server}`, answer, 403);
		}
	}
}
await expectRefused("Step 1");
for (const [server, side] of [
	[0, "a"],
	[1, "b"],
] as const) {
	expectStatus(
		"Step 1, Make trade with both ready",
		await makeTrade(server, merc(ready, side), atReady),
		403
	);
}
expectStatus(
	"Step 1, the second Make trade",
	await makeTrade(1, merc(confirmed, "b"), atConfirmed),
	403
);
await roundsFinish();
for (const pair of cut) {
	const wentOn = agreed.get(pair) === true;
	await expectAll(
		[pair],
		wentOn ? "accepted" : "open",
		wentOn ? AFTER : BEFORE
	);
}
const wentOn = [...agreed.values()].filter(Boolean).length;
console.log(
	`stop 1: ${cut.length} swaps killed, ${middle} of them in the middle of it; ${wentOn} finished, ${cut.length - wentOn} still only offered`
);

// What is held stays held, and both mercs can still get out.
for (const pair of [cancelled, declined, spent, kept]) {
	await expectHeld(pair, true);
}
for (const pair of [cancelled, declined, spent]) {
	const answer = await shop(1, pair, "a");
	expect(
		`Step 1, held bars were spent (${answer.status})`,
		answer.status >= 400 && answer.status < 500
	);
}
await expectAll([cancelled, declined, spent], "open", TIGHT_BEFORE);
expectStatus("Step 1, cancel", await press(0, cancelled, "a", "cancel"), 200);
expectStatus("Step 1, decline", await press(1, declined, "b", "decline"), 200);
expectStatus(
	"Step 1, leaving the counter",
	await leaveCounter(0, merc(ready, "a"), atReady),
	200
);
for (const pair of [cancelled, declined]) {
	await expectHeld(pair, false);
	expectStatus("Step 1, freed bars", await shop(1, pair, "a"), 200);
	await expectBoth(pair, TIGHT_SPENT);
}
await expectHeld(ready, false);
await expectBoth(ready, BEFORE);

// Step 2: taken back -------------------------------------------------------------------

const [byHand = 0, counted = 0, ...halfway] = done;
expectStatus(
	"Step 2, taken back",
	await ask(0, ADMIN_MERC, `${ADMIN}/${(await tradeOf(byHand))._id}/reverse`, {
		reason: "Example of a stop",
	}),
	200
);
const backWrites = await writesOf("back", counted);
await expectAll([byHand, counted], "accepted", BEFORE);

// Step 3: switched off, while trades are half taken back ----------------------------------

await stopServers();
await inTurns(halfway, async (pair, index) => {
	const nth = 1 + Math.floor((index * backWrites) / halfway.length);
	wrong.push(...(await killedAt("back", pair, nth)));
});
const begun = new Set<number>();
let half = 0;
for (const pair of halfway) {
	const { reversal } = await tradeOf(pair);
	if (reversal) {
		begun.add(pair);
		half += reversal.state === "running" ? 1 : 0;
	}
}
expect("No trade was half taken back at the switch", half > 0);
// Ten quiet minutes at the counter go by.
await db
	.collection<{ _id: string; expiresAt: Date }>("renown_trades")
	.updateOne({ _id: atConfirmed.id }, { $set: { expiresAt: new Date() } });
await startServers("off");
await roundsFinish();
for (const pair of halfway) {
	await expectAll([pair], "accepted", begun.has(pair) ? BEFORE : AFTER);
}
console.log(
	`stop 3: ${halfway.length} killed while taken back, ${half} of them half done; ${begun.size} finished with trading off, ${halfway.length - begun.size} never begun`
);

const { _id: keptId } = await tradeOf(kept);
for (const server of SERVERS) {
	for (const [who, path, body] of [
		[merc(kept, "a"), TRADES, undefined],
		[merc(kept, "a"), `${TRADES}/offers`, offerOf(kept)],
		[merc(kept, "b"), `${TRADES}/offers/${keptId}/accept`, { hash: "x" }],
		[merc(kept, "a"), `${TRADES}/offers/${keptId}/cancel`, {}],
		[ADMIN_MERC, ADMIN, undefined],
		[ADMIN_MERC, `${ADMIN}/rules`, {}],
		[ADMIN_MERC, `${ADMIN}/${keptId}/reverse`, { reason: "Example" }],
	] as const) {
		expectStatus(
			`Step 3, ${path} on server ${server}`,
			await ask(server, who, path, body),
			404
		);
	}
}
// The offer stays as it is; what it holds can be spent in the Store.
await expectAll([kept], "open", BEFORE);
await expectHeld(kept, true);
expectStatus("Step 3, held bars in the Store", await shop(0, spent, "a"), 200);
await expectAll([spent], "open", TIGHT_SPENT);
// Nobody can come back to the counter: it closes and frees both sides.
const closed = await tradeOf(confirmed);
expect(`Step 3, the counter is ${closed.status}`, closed.status === "expired");
await expectHeld(confirmed, false);
await expectBoth(confirmed, BEFORE);

// On again -------------------------------------------------------------------------------

await startServers("on");
await expectRefused("On again with the kinds still off");
await saveKinds(true);
expectStatus("On again, accept", await press(1, kept, "b", "accept"), 200);
await expectAll([kept], "accepted", AFTER);
// Its bars were spent meanwhile: refused, nothing moves, and A can end it.
expectStatus(
	"On again, an offer whose bars are spent",
	await press(1, spent, "b", "accept"),
	409
);
await expectAll([spent], "open", TIGHT_SPENT);
expectStatus("On again, cancel", await press(0, spent, "a", "cancel"), 200);
await expectHeld(spent, false);
expectStatus(
	"On again, a new offer",
	await sendOffer(0, late, offerOf(late)),
	200
);
expectStatus("On again, accepted", await press(1, late, "b", "accept"), 200);
await expectAll([late], "accepted", AFTER);
const again = await atCounter(ready);
for (const [server, side] of [
	[0, "a"],
	[1, "b"],
] as const) {
	expectStatus(
		"On again, Make trade",
		await makeTrade(server, merc(ready, side), again),
		200
	);
}
await expectBoth(ready, AFTER);

// Every offer that was cut short before it was agreed to still works too.
const stillOpen = cut.filter((pair) => agreed.get(pair) === false);
for (const pair of stillOpen) {
	expectStatus(
		"On again, an old offer",
		await press(1, pair, "b", "accept"),
		200
	);
}
await expectAll(stillOpen, "accepted", AFTER);
await stopServers();

if (wrong.length > 0) {
	console.error(`stop: ${wrong.length} wrong\n${wrong.join("\n")}`);
	process.exit(1);
}
console.log(
	`stop: ${nextPair + 1} pairs of mercs, and everybody has what they should`
);
process.exit(0);
