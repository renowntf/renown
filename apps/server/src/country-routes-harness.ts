import { afterAll, beforeEach, setSystemTime } from "bun:test";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	type TestSession,
} from "./test-helpers/route-app";

// The country route tests' shared setup: the app on a fake database, the
// signed-in merc and the stored rows. Used by country-setting-routes.test.ts
// and country-boards-routes.test.ts.
// Example data only: the mercs, countries, servers and dates below are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;

/** Signs a merc in, or out with null. */
export function setAuthSession(value: TestSession | null): void {
	authSession = value;
}

function mockModules(): void {
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: createTestEnv(),
		session: () => authSession,
	});
}
mockModules();

// Loaded after the mocks: the store reaches @renown/db, which must not load
// the real MongoDB driver in a test.
export const { forgetCountryChecks, PLAYER_COUNTRIES, refreshSteamCountries } =
	await import("./country-store");
const { forgetStatBoards } = await import("./routes/mvm-stats");
const { default: app } = await import("./index");
const { getJson, request } = createRequests(app);
export { request };

export const START = Date.parse("2026-11-20T12:00:00.000Z");

export const me = { id: "country-merc-1", name: "Example Scout" };

/** A made-up Steam id: 7656119800000 and four digits. */
export function sid(n: number): string {
	return `7656119800000${String(n).padStart(4, "0")}`;
}

/** A GET that must answer 200: its JSON body. */
export async function json<T>(path: string): Promise<T> {
	return (await getJson<T>(path)).data;
}

export async function putCountry(setting: unknown): Promise<Response> {
	return await request("/api/renown/me/country", {
		body: JSON.stringify({ setting }),
		headers: { "content-type": "application/json" },
		method: "PUT",
	});
}

/** One stored leaderboard row, as a game server sync writes it. */
export function row(
	n: number,
	value: number,
	board: { mapId?: string; mode?: string; scope?: string; unit?: string } = {}
) {
	return {
		displayName: `Merc ${n}`,
		mapId: board.mapId ?? "global",
		mode: board.mode ?? "global",
		scope: board.scope ?? "career",
		steamId: sid(n),
		unit: board.unit ?? "level",
		updatedAt: new Date(START + n),
		value,
	};
}

/** Mercs' countries as the site setting and Steam left them. */
export function countries(
	entries: Record<number, { site?: string; steam?: string }>
) {
	database.seed(
		PLAYER_COUNTRIES,
		Object.entries(entries).map(([n, fields]) => ({
			_id: sid(Number(n)),
			country:
				fields.site === "hidden" ? null : (fields.site ?? fields.steam ?? null),
			...fields,
			updatedAt: new Date(START),
		}))
	);
}

/** Points the app at this file's database and session, and resets both before each test. */
export function useCountryRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		forgetCountryChecks();
		forgetStatBoards();
		setSystemTime(new Date(START));
		database.seed("account", [
			{ accountId: sid(1), providerId: "steam", userId: me.id },
		]);
	});

	afterAll(() => {
		setSystemTime();
	});
}
