import { afterAll, beforeEach, expect, mock, setSystemTime } from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_SEASON,
	resolveSeason,
} from "@renown/game-data";
import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { seasonSyncXp } from "./test-helpers/sync-payload";

// The Locker route tests (cosmetics-routes.test.ts, cosmetics-slots-routes
// .test.ts). Example data only: the mercs, servers and dates are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export const database = createFakeMongoClient();
let authSession: AuthSession | null = null;

export function signIn(value: AuthSession["user"] | null): void {
	authSession = value ? { user: value } : null;
}
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";
export const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: ORIGIN,
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: ORIGIN,
	STEAM_API_KEY: undefined as string | undefined,
};
mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
mock.module("@renown/env/server", () => ({ env: testEnv }));
mock.module("@renown/auth", () => ({
	auth: {
		api: { getSession: async () => authSession },
		handler: async () => new Response("Not implemented", { status: 501 }),
	},
}));
mock.module("evlog", () => ({ initLogger: () => undefined }));
mock.module("evlog/better-auth", () => ({
	createAuthMiddleware:
		() => async (_log: unknown, _headers: Headers, _path: string) =>
			undefined,
}));
mock.module("evlog/hono", () => ({
	evlog:
		() => async (context: MiddlewareContext, next: () => Promise<void>) => {
			context.set("log", {});
			await next();
		},
}));
mock.module("evlog/fs", () => ({ createFsDrain: () => undefined }));

const { default: app } = await import("./index");

export const merc = {
	id: "locker-merc-1",
	name: "Example Merc",
	steamId: "76561198000055001",
};
export const other = {
	id: "locker-merc-2",
	name: "Example Squadmate",
	steamId: "76561198000055002",
};
export const EMAIL_ONLY = { id: "locker-email-only", name: "Example Email" };

/** The first minute of Smissmas 2026, the launch season (DEFAULT_SEASON). */
export const SMISSMAS_START = Date.parse("2026-12-01T00:00:00.000Z");
/** The first minute of Season 2, the month after the launch season. */
export const SEASON_2_START = Date.parse("2027-01-16T00:00:00.000Z");
export let clock = SMISSMAS_START;
let sequence = 0;

export function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(ms));
}

export async function request(
	path: string,
	init?: RequestInit
): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

export async function json<T = Record<string, unknown>>(
	path: string,
	init?: RequestInit
): Promise<{ data: T & { error?: string }; status: number }> {
	const response = await request(path, init);
	return {
		data: (await response.json()) as T & { error?: string },
		status: response.status,
	};
}

/** A site write: JSON body from the site's own origin. */
export function siteWrite(method: "POST" | "PUT", body: unknown): RequestInit {
	return {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json", origin: ORIGIN },
		method,
	};
}

export interface MeAnswer {
	earnedTitles: string[];
	equipped: Record<string, string>;
	metalScrap: number;
	owned: string[];
	steamId: string;
}

export interface InGameItem {
	classes: string[];
	defindex: number;
	effect?: number;
	model?: string;
	paint?: [number, number];
	quality: number;
}

export interface InGameWeapons {
	australium: number[];
	killstreak?: number;
	sheen?: number;
}

export interface PlayerAnswer {
	equipped: Record<string, string>;
	inGame: InGameItem[];
	steamId: string;
	weapons: InGameWeapons;
}

/** The player answer of a merc who wears nothing, without the Steam id. */
export const NOTHING_WORN: Omit<PlayerAnswer, "steamId"> = {
	equipped: {},
	inGame: [],
	weapons: { australium: [] },
};

export async function equip(kind: string, itemId: string | null) {
	return await json<MeAnswer>(
		"/api/renown/cosmetics/equip",
		siteWrite("PUT", { itemId, kind })
	);
}

export async function player(steamId = merc.steamId): Promise<PlayerAnswer> {
	const answer = await json<PlayerAnswer>(
		`/api/renown/cosmetics/player/${steamId}`
	);
	expect(answer.status).toBe(200);
	return answer.data;
}

export async function players(
	ids: readonly string[]
): Promise<Record<string, Record<string, string>>> {
	const answer = await json<{
		players: Record<string, Record<string, string>>;
	}>(`/api/renown/cosmetics/players?ids=${ids.join(",")}`);
	expect(answer.status).toBe(200);
	return answer.data.players;
}

/** Puts a wallet in place, as a buy, a grant or a payout would have left it. */
export async function seedWallet(
	steamId: string,
	owned: string[],
	extra: Record<string, unknown> = {}
): Promise<void> {
	await database.collection("renown_cosmetics").deleteOne({ _id: steamId });
	await database.collection("renown_cosmetics").insertOne({
		_id: steamId,
		createdAt: new Date(clock),
		creditCount: 0,
		credited: [],
		equipped: {},
		metalScrap: 0,
		owned,
		updatedAt: new Date(clock),
		...extra,
	});
}

export function wallet(steamId = merc.steamId) {
	return database
		.documents("renown_cosmetics")
		.find((doc) => doc._id === steamId) as
		| {
				equipped?: Record<string, string | null>;
				metalScrap?: number;
				owned?: string[];
		  }
		| undefined;
}

/** One game server sync for the merc, accepted. */
export async function sync(
	contracts: RenownSyncPayload["contracts"],
	seasonXp = 0
): Promise<void> {
	sequence += 1;
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts,
			map: "mvm_decoy",
			mode: "rift",
			seasonNumber: resolveSeason(
				{ ...DEFAULT_SEASON, mode: "automated" },
				new Date(clock)
			).number,
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date(clock).toISOString(),
			xp: seasonSyncXp(seasonXp),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as { error?: string };
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
}

/**
 * Call once at the top of a Locker test file: a clean database, the two
 * mercs and the automated season before each test. Bun registers a hook for
 * the file that calls it, so hooks at the top of this shared file would
 * run for the first test file only.
 */
export function useCosmeticsRoutes(): void {
	beforeEach(async () => {
		database.clear();
		authSession = null;
		sequence = 0;
		setClock(SMISSMAS_START);
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
			{ accountId: other.steamId, providerId: "steam", userId: other.id },
		]);
		await database.collection("renown_game_config").insertOne({
			...DEFAULT_ADMIN_CONFIG,
			_id: "current",
			season: { ...DEFAULT_SEASON, mode: "automated" },
		});
	});

	afterAll(() => {
		setSystemTime();
	});
}
