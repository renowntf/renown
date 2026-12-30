// When the dev Steam account tool (dev-steam-account.ts) may run: only with
// its dev flag, never with NODE_ENV=production, and only on a MongoDB on this
// machine. The tool is not part of any build: the API bundle is built from
// apps/server/src/index.ts and the site from apps/web, neither imports tools/.

/** The Steam ID of the dev account: account number 0, which Steam never gives anyone. */
export const DEV_STEAM_ID = "76561197960265728";

const MOST_ACCOUNTS = 1000;

/**
 * The Steam ID of made-up account `number`: the dev account itself for 0, and
 * the numbers just below it for more. Steam's own accounts start above it, so
 * none of these can ever be a real person's.
 */
export function devSteamId(number: number): string {
	if (!(Number.isInteger(number) && number >= 0 && number < MOST_ACCOUNTS)) {
		throw new Error(`Account number 0 to ${MOST_ACCOUNTS - 1}, not ${number}`);
	}
	return String(BigInt(DEV_STEAM_ID) - BigInt(number));
}

export const DEV_STEAM_FLAG = "RENOWN_DEV_STEAM";

export interface DevSteamEnv {
	DATABASE_URL?: string;
	NODE_ENV?: string;
	RENOWN_DEV_STEAM?: string;
}

const LOCAL_MONGO = /^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w-]+$/;

/** Why the tool refuses to run here, or null when it may. */
export function devSteamRefusal(env: DevSteamEnv): string | null {
	if (env[DEV_STEAM_FLAG] !== "1") {
		return `Set ${DEV_STEAM_FLAG}=1: the dev Steam account is for a local dev stack only.`;
	}
	if (env.NODE_ENV === "production") {
		return "NODE_ENV is production: the dev Steam account never goes there.";
	}
	if (!LOCAL_MONGO.test(env.DATABASE_URL ?? "")) {
		return "DATABASE_URL must be a MongoDB on this machine (mongodb://127.0.0.1:<port>/<name>).";
	}
	return null;
}
