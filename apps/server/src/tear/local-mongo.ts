// The tear models empty and drop whole databases, so they only ever run on a
// local MongoDB: one plain mongodb:// address on this machine, with no
// database, options or credentials that could point them at another one.
// Each run names its databases after itself, so two runs on one machine never
// drop each other's.

/** Every database the tear models make starts with this. */
export const TEAR_DB_PREFIX = "renown_tear_";
const RUN_ID = /^\d+$/;

/** TEAR_MONGO_URL, checked: mongodb://127.0.0.1:<port> or localhost only. */
export function localMongoUrl(): string {
	const raw = process.env.TEAR_MONGO_URL;
	if (!raw) {
		throw new Error("TEAR_MONGO_URL is not set: point it at a local MongoDB");
	}
	let url: URL;
	try {
		url = new URL(raw);
	} catch (error) {
		throw new Error("TEAR_MONGO_URL is not one mongodb:// address", {
			cause: error,
		});
	}
	const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
	const bare =
		(url.pathname === "" || url.pathname === "/") &&
		url.search === "" &&
		url.hash === "" &&
		url.username === "" &&
		url.password === "";
	if (url.protocol !== "mongodb:" || !local || !bare) {
		throw new Error(
			"TEAR_MONGO_URL must be mongodb://127.0.0.1:<port> or mongodb://localhost:<port>, with no database, options or credentials"
		);
	}
	return `mongodb://${url.host}`;
}

/**
 * The start of this run's database names. run.ts sets TEAR_RUN_ID for the
 * hosts it starts; a host started on its own is its own run.
 */
export function runDatabasePrefix(): string {
	const run = process.env.TEAR_RUN_ID ?? String(process.pid);
	if (!RUN_ID.test(run)) {
		throw new Error("TEAR_RUN_ID must be a number");
	}
	return `${TEAR_DB_PREFIX}${run}_`;
}

/**
 * The database of this process. One it starts itself can share it: that one
 * gets the number of its owner in TEAR_DATABASE_OF, and the same TEAR_RUN_ID.
 */
export function runDatabase(): string {
	const owner = process.env.TEAR_DATABASE_OF ?? String(process.pid);
	if (!RUN_ID.test(owner)) {
		throw new Error("TEAR_DATABASE_OF must be a number");
	}
	return `${runDatabasePrefix()}${owner}`;
}
