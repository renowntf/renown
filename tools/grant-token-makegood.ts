// Gives each merc who lost tokens before the #262 fix one Freelance token of
// their choice (#269), as a claim that waits in their backpack. Who is
// affected, and why a second run gives nothing twice:
// apps/server/src/token-makegood.ts.
//
// Usage:
//   MONGO_URL=mongodb://127.0.0.1:27017/<db> bun tools/grant-token-makegood.ts \
//     --records <folder> --records <folder> --records <folder> \
//     --site <file> [--backup <folder> --apply]
//
//   --records  A copy of one game server's addons/sourcemod/data/sqlite folder
//              from the #262 backup, with renown.sq3 and clientprefs-sqlite.sq3
//              (and their -wal files, when there are any). Once per server.
//   --site     The website's renown_server_progress rows from the same backup,
//              as mongoexport or bsondump writes them.
//   --backup   Where --apply first saves the affected mercs' rows.
//   --apply    Gives the grants. Without it nothing is written.
//
// It prints counts only, never a Steam ID. The backup file has them: it stays
// on the server. MONGO_URL falls back to DATABASE_URL, the name the server
// reads it by. Its modules check the API's own settings on import, so run it
// where those are set, or set the ones it names.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parseArgs } from "node:util";

import type { StoredServerProgress } from "../apps/server/src/domain";
import {
	countMakegoodGrants,
	grantMakegood,
	type MakegoodBackup,
	planMakegood,
} from "../apps/server/src/token-makegood";
import { disconnectDatabase } from "../packages/db/src/index";
import { readServerRecords } from "./token-makegood-records";

const { values: args } = parseArgs({
	options: {
		apply: { default: false, type: "boolean" },
		backup: { type: "string" },
		records: { multiple: true, type: "string" },
		site: { type: "string" },
	},
});
const url = process.env.MONGO_URL ?? process.env.DATABASE_URL;
const { apply, backup, records = [], site } = args;
if (!(url && site) || records.length === 0 || (apply && !backup)) {
	console.error(
		"usage: MONGO_URL=<mongodb url> bun tools/grant-token-makegood.ts --records <folder> [--records <folder>] --site <file> [--backup <folder> --apply]"
	);
	process.exit(1);
}

const fromServer = createRequire(
	new URL("../apps/server/package.json", import.meta.url)
);
const { BSON, MongoClient } = fromServer("mongodb") as typeof import("mongodb");

/** The website's rows: one JSON document a line, or one JSON array. */
async function readSiteRows(file: string): Promise<StoredServerProgress[]> {
	const text = (await readFile(file, "utf8")).trim();
	const rows = text.startsWith("[")
		? BSON.EJSON.parse(text)
		: text
				.split("\n")
				.filter((line) => line.trim() !== "")
				.map((line) => BSON.EJSON.parse(line));
	return rows as StoredServerProgress[];
}

/** Saves the rows in a new file; an older backup is never written over. */
async function saveBackup(folder: string, rows: MakegoodBackup): Promise<void> {
	await mkdir(folder, { recursive: true });
	const stamp = new Date().toISOString().replaceAll(":", "-");
	const file = join(folder, `token-makegood-262-${stamp}.json`);
	await writeFile(file, BSON.EJSON.stringify(rows, { relaxed: false }), {
		flag: "wx",
		mode: 0o600,
	});
	console.log(
		`backup: ${rows.progress.length} progress rows and ${rows.grants.length} grants in ${file}`
	);
}

const servers = records.map(readServerRecords);
const siteRows = await readSiteRows(site);
const plan = planMakegood(servers, siteRows);
const cookies = servers.reduce((sum, server) => sum + server.cookies.length, 0);
console.log(
	`records: ${servers.length} game servers, ${cookies} token cookies, ${siteRows.length} website rows`
);
console.log(`picked up a token before the fix: ${plan.checked} mercs`);
console.log(`lost tokens: ${plan.affected.length} mercs`);
console.log(
	`fewer tokens than drops, but crafting explains it (no grant): ${plan.crafted} mercs`
);

const mongo = new MongoClient(url);
await mongo.connect();
try {
	const db = mongo.db();
	const before = await countMakegoodGrants(db, plan.affected);
	console.log(`have the grant already: ${before} mercs`);
	if (apply && backup) {
		const given = await grantMakegood(db, plan.affected, new Date(), (rows) =>
			saveBackup(backup, rows)
		);
		const after = await countMakegoodGrants(db, plan.affected);
		console.log(`grants given: ${given}, now ${after}`);
		if (after !== plan.affected.length) {
			console.error("Not every affected merc has the grant: run it again.");
			process.exitCode = 1;
		}
	} else {
		console.log(
			`dry run: --apply would give ${plan.affected.length - before} grants. Nothing was written.`
		);
	}
} finally {
	await mongo.close();
	// The server's own modules open its database on import, and an open
	// connection keeps the script from ending.
	await disconnectDatabase();
}
