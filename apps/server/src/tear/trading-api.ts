import { accept, buy, db, takeBack, THIRD } from "./trading-stage";

// One API process of the trading tries, started by trading-kill.ts,
// trading-chain.ts and trading-stop.ts:
//
//   bun src/tear/trading-api.ts accept <pair> <nth>   B accepts the offer
//   bun src/tear/trading-api.ts buy <pair> <nth>      A buys in the Store
//   bun src/tear/trading-api.ts back <pair> <nth>     an admin takes it back
//   bun src/tear/trading-api.ts back-b <pair> <nth>   the one B sent to A
//   bun src/tear/trading-api.ts race <first> <last>   all of both at once,
//                                                     when a line comes in
//
// Right before its `nth` write to the database the process is killed as a
// server that loses its power is: nothing of it runs on. With 0 it lives, and
// says how many writes there were.

const WRITES = [
	"bulkWrite",
	"deleteMany",
	"deleteOne",
	"findOneAndDelete",
	"findOneAndReplace",
	"findOneAndUpdate",
	"insertMany",
	"insertOne",
	"replaceOne",
	"updateMany",
	"updateOne",
] as const;
type Write = (...args: unknown[]) => Promise<unknown>;

const [job = "", first = "", second = ""] = process.argv.slice(2);
const pair = Number(first);
let writes = 0;

/** Counts every write of this process and ends it right before one. */
function killBefore(nth: number): void {
	const collection = Object.getPrototypeOf(
		db.collection("renown_trades")
	) as Record<string, Write | undefined>;
	for (const name of WRITES) {
		const write = collection[name];
		if (!write) {
			throw new Error(`The database driver has no ${name}`);
		}
		collection[name] = async function counted(this: unknown, ...args) {
			writes += 1;
			if (writes === nth) {
				process.kill(process.pid, "SIGKILL");
				// Not one step further, should the signal take a moment.
				await new Promise(() => undefined);
			}
			return await write.apply(this, args);
		};
	}
}

/** The answer for trading-kill.ts, on a line of its own. */
function say(answer: Record<string, unknown>): void {
	console.log(`TRY ${JSON.stringify(answer)}`);
}

if (job === "race") {
	const pairs = Array.from(
		{ length: Number(second) - pair + 1 },
		(_, index) => pair + index
	);
	say({ ready: true });
	for await (const _line of console) {
		break;
	}
	const answers = await Promise.all(
		pairs.flatMap((one) => [
			accept(one),
			buy(one, "a", THIRD),
			buy(one, "b", THIRD),
		])
	);
	say({ statuses: answers.map(({ status }) => status) });
} else {
	killBefore(Number(second));
	const jobs: Record<string, () => ReturnType<typeof accept>> = {
		accept: () => accept(pair),
		back: () => takeBack(pair),
		"back-b": () => takeBack(pair, "b"),
		buy: () => buy(pair, "a", THIRD),
	};
	const press = jobs[job];
	if (!press) {
		throw new Error(`No job "${job}"`);
	}
	const { data, status } = await press();
	say({ error: data.error, status, writes });
}
process.exit(0);
