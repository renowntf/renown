// Runs the tear model tests (src/tear/*.tear.ts) on a local MongoDB:
// first every replay pinned in tear.pins.json (the bugs tear found, as
// regression tests), then a fresh search of each model. Each host makes its
// own throwaway database (boot.ts); they are dropped at the end.
// Last come the trades with a killed API (trading-kill.ts), trades taken back
// one after the other (trading-chain.ts) and the stop of trading
// (trading-stop.ts).
//
//   TEAR_MONGO_URL=mongodb://127.0.0.1:27017 bun run test:tear
//
// TEAR_RUNS (default 100) and TEAR_TIME (default 3m) bound the search.

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { MongoClient } from "mongodb";

import { localMongoUrl, runDatabasePrefix } from "./local-mongo";

interface Pin {
	bug?: boolean;
	file: string;
	id: string;
	token: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const mongoUrl = localMongoUrl();
// The hosts this run starts name their databases after it (boot.ts), so the
// cleanup below drops only this run's, never another run's on the same machine.
process.env.TEAR_RUN_ID = String(process.pid);
const ownDatabases = runDatabasePrefix();
const runs = process.env.TEAR_RUNS ?? "100";
const time = process.env.TEAR_TIME ?? "3m";

function tear(args: string[]): number {
	const result = spawnSync("bunx", ["--bun", "tear", "test", ...args], {
		cwd: root,
		env: process.env,
		stdio: "inherit",
	});
	return result.status ?? 3;
}

const failures: string[] = [];
try {
	const pins = (
		JSON.parse(readFileSync(join(root, "tear.pins.json"), "utf8")) as {
			pins: Pin[];
		}
	).pins;
	for (const pin of pins) {
		// A bug pin replays the planted bug (the code before the fix) and must
		// still fail: it proves the model catches that bug.
		const code = tear([
			pin.file,
			"--replay",
			pin.token,
			...(pin.bug ? ["--plant-bug"] : []),
		]);
		if (code !== (pin.bug ? 1 : 0)) {
			failures.push(`pin ${pin.id} (exit ${code})`);
		}
	}
	const models = readdirSync(join(root, "src/tear"))
		.filter((name) => name.endsWith(".tear.ts"))
		.map((name) => `src/tear/${name}`);
	for (const model of models) {
		const code = tear([model, "--runs", runs, "--time", time]);
		if (code !== 0) {
			failures.push(`${model} (exit ${code})`);
		}
	}
	// Trades, Store purchases and trades taken back with API processes that
	// are killed, then trading turned on, stopped, switched off and turned on again.
	for (const name of [
		"trading-kill.ts",
		"trading-chain.ts",
		"trading-stop.ts",
	]) {
		const trades = spawnSync("bun", [`src/tear/${name}`], {
			cwd: root,
			env: process.env,
			stdio: "inherit",
		});
		if (trades.status !== 0) {
			failures.push(`${name} (exit ${trades.status})`);
		}
	}
} finally {
	const client = new MongoClient(mongoUrl);
	try {
		const { databases } = await client.db().admin().listDatabases();
		for (const { name } of databases) {
			if (name.startsWith(ownDatabases)) {
				await client.db(name).dropDatabase();
			}
		}
	} finally {
		await client.close();
	}
}

if (failures.length > 0) {
	console.error(`tear: failed: ${failures.join(", ")}`);
	process.exit(1);
}
console.log("tear: every pin and model passed");
