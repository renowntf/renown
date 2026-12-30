import { join } from "node:path";

import { spawn } from "bun";

import { plus, timesPaid, wrongWith, wrongWithTrade } from "./trading-books";
import {
	accept,
	AFTER,
	BEFORE,
	buy,
	db,
	FRAME,
	offer,
	openBackpack,
	type Side,
	seedPair,
	THIRD,
	tradeOf,
} from "./trading-stage";

// The trading try on a real MongoDB, with real API processes
// (trading-api.ts). Run by run.ts, or by itself with TEAR_MONGO_URL set:
//
//   1. a swap and Store purchases with nothing in their way;
//   2. the same swap once for every write it makes, the API killed right
//      before that write. Then the merc presses again, or nobody does and the
//      next round of the server finishes it;
//   3. a Store purchase, killed at every write and pressed again;
//   4. two API processes that accept the same offers and buy the same things
//      for the same mercs at the same moment.
//
// After each of them everybody has what they should, once, and the wallets,
// the bar ledger, the backpacks and the history agree (trading-books.ts).
// Example data only.

const { sweepTrades } = await import("../trading/sweep");

/** API processes at the same time. */
const PROCESSES = 4;
const RACE_PAIRS = 12;
const ANSWER = "TRY ";

const wrong: string[] = [];
let nextPair = 0;

async function newPairs(count: number, withOffer = true): Promise<number[]> {
	const pairs = Array.from({ length: count }, () => nextPair++);
	await inTurns(pairs, async (pair) => {
		await seedPair(pair);
		if (withOffer) {
			await offer(pair);
		}
	});
	return pairs;
}

/** Runs the work for each, a few at a time. */
async function inTurns<T>(
	list: readonly T[],
	work: (one: T, index: number) => Promise<void>
): Promise<void> {
	let next = 0;
	const worker = async () => {
		while (next < list.length) {
			const index = next++;
			await work(list[index] as T, index);
		}
	};
	await Promise.all(Array.from({ length: PROCESSES }, worker));
}

function startApi(...args: (number | string)[]) {
	return spawn(
		["bun", join(import.meta.dir, "trading-api.ts"), ...args.map(String)],
		{
			env: {
				...process.env,
				TEAR_DATABASE_OF: String(process.pid),
				TEAR_RUN_ID: process.env.TEAR_RUN_ID ?? String(process.pid),
			},
			stderr: "inherit",
			stdin: "pipe",
			stdout: "pipe",
		}
	);
}

function answersIn(text: string): Record<string, unknown>[] {
	return text
		.split("\n")
		.filter((line) => line.startsWith(ANSWER))
		.map((line) => JSON.parse(line.slice(ANSWER.length)));
}

/** A request that nothing stops. Answers how many writes it made. */
async function writesOf(job: string, pair: number): Promise<number> {
	const api = startApi(job, pair, 0);
	const [answer] = answersIn(await new Response(api.stdout).text());
	if ((await api.exited) !== 0 || answer?.status !== 200) {
		throw new Error(`${job} did not go through: ${JSON.stringify(answer)}`);
	}
	return Number(answer.writes);
}

/** The same request, killed right before its `nth` write. */
async function killedAt(job: string, pair: number, nth: number) {
	const api = startApi(job, pair, nth);
	const [answer] = answersIn(await new Response(api.stdout).text());
	await api.exited;
	if (api.signalCode !== "SIGKILL") {
		wrong.push(
			`${job} at write ${nth} was not killed: ${JSON.stringify(answer)}`
		);
	}
}

async function sweep(): Promise<void> {
	const failed = await sweepTrades(db, new Date());
	if (failed > 0) {
		wrong.push(`${failed} trades could not be finished`);
	}
}

// 1. Nothing in the way --------------------------------------------------------

async function plainSwap(): Promise<number> {
	const [pair = 0] = await newPairs(1);
	const writes = await writesOf("accept", pair);
	wrong.push(...(await wrongWithTrade(pair, "accepted", AFTER)));
	// B buys the traded item once more, which is a purchase of its own.
	const { status } = await buy(pair, "b", FRAME);
	if (status !== 200) {
		wrong.push(`The purchase after the swap answered ${status}`);
	}
	wrong.push(...(await wrongWith(pair, "b", plus(AFTER.b, FRAME))));
	console.log(`trading: a swap of ${writes} writes and Store purchases`);
	return writes;
}

// 2. A swap that is killed -----------------------------------------------------

async function killedSwaps(writes: number, again: boolean): Promise<void> {
	const pairs = await newPairs(writes);
	await inTurns(pairs, (pair, index) => killedAt("accept", pair, index + 1));
	const left = new Map<string, number>();
	const open = new Set<number>();
	for (const pair of pairs) {
		const { phase, status } = await tradeOf(pair);
		const at = status === "settling" ? `${phase}` : status;
		left.set(at, (left.get(at) ?? 0) + 1);
		if (status === "open") {
			open.add(pair);
		}
	}
	// Without these the kills did not come in the middle.
	for (const at of ["take", "give"]) {
		if (!left.has(at)) {
			wrong.push(`No swap was killed at "${at}"`);
		}
	}
	if (again) {
		await inTurns(pairs, async (pair) => {
			const { data, status } = await accept(pair);
			if (status !== 200) {
				wrong.push(`Pair ${pair} pressed again: ${status} ${data.error}`);
			}
		});
	} else {
		await sweep();
	}
	for (const pair of pairs) {
		const stays = open.has(pair) && !again;
		wrong.push(
			...(await wrongWithTrade(
				pair,
				stays ? "open" : "accepted",
				stays ? BEFORE : AFTER
			))
		);
	}
	const places = [...left].map(([at, count]) => `${count} ${at}`).join(", ");
	console.log(
		`trading: ${pairs.length} swaps killed (${places}), ${again ? "pressed again" : "finished by the next round"}`
	);
}

// 3. A purchase that is killed ---------------------------------------------------

async function killedPurchases(): Promise<void> {
	const [plain = 0] = await newPairs(1, false);
	const writes = await writesOf("buy", plain);
	const pairs = await newPairs(writes, false);
	await inTurns(pairs, (pair, index) => killedAt("buy", pair, index + 1));
	for (const pair of [plain, ...pairs]) {
		// 409 when the first try had paid: it is in the backpack already.
		const { status } = await buy(pair, "a", THIRD);
		if (!(status === 200 || status === 409)) {
			wrong.push(`Pair ${pair} bought again: ${status}`);
		}
		// Killed between the wallet and the ledger, the next look at the
		// backpack marks the entry (bar-store.ts settleLedger).
		await openBackpack(pair, "a");
		await expectBought(pair, "a", BEFORE);
	}
	console.log(`trading: ${pairs.length} Store purchases killed`);
}

async function expectBought(
	pair: number,
	side: Side,
	has: typeof BEFORE
): Promise<void> {
	wrong.push(...(await wrongWith(pair, side, plus(has[side], THIRD))));
	const paid = await timesPaid(pair, side, THIRD);
	if (paid !== 1) {
		wrong.push(`pair ${pair} ${side}: paid ${paid} times`);
	}
}

// 4. Two processes at once -------------------------------------------------------

/** "24 x 200, 12 x 409": the answers of one process. */
function countsOf(statuses: unknown): string {
	const counts = new Map<string, number>();
	for (const status of statuses as unknown[]) {
		counts.set(String(status), (counts.get(String(status)) ?? 0) + 1);
	}
	return [...counts]
		.map(([status, count]) => `${count} x ${status}`)
		.join(", ");
}

/** What a process says: when its first answer is there, and all of it. */
function listen(out: ReadableStream<Uint8Array>) {
	let started: () => void = () => undefined;
	let failed: (error: Error) => void = () => undefined;
	const ready = new Promise<void>((resolve, reject) => {
		started = resolve;
		failed = reject;
	});
	const read = async () => {
		const decoder = new TextDecoder();
		let text = "";
		for await (const part of out) {
			text += decoder.decode(part, { stream: true });
			if (text.includes(ANSWER)) {
				started();
			}
		}
		failed(new Error("An API process did not start"));
		return text;
	};
	return { all: read(), ready };
}

async function twoProcesses(): Promise<void> {
	const pairs = await newPairs(RACE_PAIRS);
	const range = [pairs[0] ?? 0, pairs.at(-1) ?? 0];
	const apis = [startApi("race", ...range), startApi("race", ...range)];
	const heard = apis.map((api) => listen(api.stdout));
	await Promise.all(heard.map(({ ready }) => ready));
	for (const api of apis) {
		api.stdin.write("go\n");
		api.stdin.end();
	}
	// The server's own round comes in between too. A trade it leaves to the
	// others is no fault yet.
	const [texts] = await Promise.all([
		Promise.all(heard.map(({ all }) => all)),
		sweepTrades(db, new Date()),
	]);
	const statuses = texts.map((text) => answersIn(text).at(-1)?.statuses);
	if (!statuses.every(Array.isArray)) {
		throw new Error("An API process stopped in the race");
	}
	await sweep();
	for (const pair of pairs) {
		for (const side of ["a", "b"] as const) {
			// Whoever was told to try again does.
			await buy(pair, side, THIRD);
			await expectBought(pair, side, AFTER);
		}
		wrong.push(
			...(await wrongWithTrade(pair, "accepted", {
				a: plus(AFTER.a, THIRD),
				b: plus(AFTER.b, THIRD),
			}))
		);
	}
	console.log(
		`trading: ${pairs.length} swaps raced by two API processes (${statuses.map(countsOf).join(" | ")})`
	);
}

const writes = await plainSwap();
await killedSwaps(writes, true);
await killedSwaps(writes, false);
await killedPurchases();
await twoProcesses();

if (wrong.length > 0) {
	console.error(`trading: ${wrong.length} wrong\n${wrong.join("\n")}`);
	process.exit(1);
}
console.log("trading: everybody has what they should");
process.exit(0);
