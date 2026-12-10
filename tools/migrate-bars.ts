// Runs the Australium bars migration (apps/server/src/bars-migration.ts) by
// hand against one database. The server runs the same migration at every
// start; this is for checking a database first, or moving it while no new
// build runs yet.
//
// Usage:
//   MONGO_URL=mongodb://127.0.0.1:27017/<db> bun tools/migrate-bars.ts --dry-run
//   MONGO_URL=mongodb://127.0.0.1:27017/<db> bun tools/migrate-bars.ts
//
// --dry-run prints the counts and the wallet totals and writes nothing.
// MONGO_URL falls back to DATABASE_URL, the name the server reads it by.

import { createRequire } from "node:module";

import {
	describeBarsMigration,
	migrateToBars,
} from "../apps/server/src/bars-migration";

const url = process.env.MONGO_URL ?? process.env.DATABASE_URL;
if (!url) {
	console.error("usage: MONGO_URL=<mongodb url> bun tools/migrate-bars.ts");
	process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");

const fromServer = createRequire(
	new URL("../apps/server/package.json", import.meta.url)
);
const { MongoClient } = fromServer("mongodb") as typeof import("mongodb");

const mongo = new MongoClient(url);
await mongo.connect();
try {
	const result = await migrateToBars(mongo.db(), { dryRun });
	for (const line of describeBarsMigration(result)) {
		console.log(line);
	}
	if (result.walletTotals.before !== result.walletTotals.after) {
		console.error("Wallet totals differ: check the wallets before going on.");
		process.exitCode = 1;
	}
} finally {
	await mongo.close();
}
