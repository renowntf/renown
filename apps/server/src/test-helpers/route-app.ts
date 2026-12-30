import { expect, mock } from "bun:test";
import { staffRoleOf } from "@renown/game-data";

// What every route test file sets up before it loads the app: the module
// mocks (database, env, auth, evlog) and the request helpers. Bun keeps one
// module registry per process, so a file that shares a harness with others
// calls mockRouteModules again before its tests to point the app back at its
// own database, env and session.

/** The sync token every route test uses: game servers send it. */
export const TEST_SYNC_TOKEN =
	"renown-test-sync-token-012345678901234567890123";
export const TEST_ORIGIN = "http://localhost:3000";

/** The session a signed-in test user has, as Better Auth hands it out. */
export interface TestSession {
	session?: { id: string; secondStepAt?: Date | null };
	user: {
		id: string;
		image?: string | null;
		name: string;
		role?: string;
	};
}

/** The id of a staff test session. */
export const SESSION_ID = "example-session";

/**
 * The session as the app reads it. Staff who say nothing about their second
 * step passed it just now, whatever the test's clock says, so the tests of
 * roles need not set it up. The guard's own tests use staff-session.ts.
 */
export function withPassedStep(
	signedIn: { session?: unknown; user: object } | null
) {
	const role = (signedIn?.user as { role?: unknown } | undefined)?.role;
	return signedIn && !signedIn.session && staffRoleOf(role)
		? {
				...signedIn,
				session: {
					id: SESSION_ID,
					secondStepAt: new Date("2100-01-01T00:00:00.000Z"),
				},
			}
		: signedIn;
}

/**
 * The server env of a route test: fleet off, play open, one sync token and
 * two known game servers. `extra` adds or overrides keys.
 */
export function createTestEnv<Extra extends Record<string, unknown>>(
	extra: Extra = {} as Extra
) {
	return {
		ALCHEMY_API_KEY: undefined as string | undefined,
		ALCHEMY_API_URL: undefined as string | undefined,
		CORS_ORIGIN: TEST_ORIGIN,
		/** The bot service token: unset, as on a host without the bots. */
		RENOWN_BOT_API_TOKEN: undefined as string | undefined,
		RENOWN_FLEET: "off",
		RENOWN_FLEET_DAILY_WAKES: 60,
		RENOWN_FLEET_SERVERS: undefined as string | undefined,
		// Production starts closed. The tests of playing run with it open.
		RENOWN_PLAY: "open" as "closed" | "open",
		RENOWN_SYNC_SERVER_ID: "teufort-01",
		RENOWN_SYNC_SERVER_IDS: "expeditions-01",
		RENOWN_SYNC_TOKEN: TEST_SYNC_TOKEN,
		// Off, as in production. The trade tests switch it on.
		RENOWN_TRADING: "off",
		RENOWN_WEB_SPELL_PURCHASES: "off",
		RENOWN_WEB_URL: TEST_ORIGIN,
		...extra,
	};
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export interface RouteModules {
	/** The collection `@renown/db` hands out for a name. */
	collection: (name: string) => unknown;
	env: object;
	/** The session `auth.api.getSession` answers, read on every call. */
	session: () => TestSession | null;
}

/** Mocks the modules the app reads at load: run it before importing ./index. */
export function mockRouteModules({
	collection,
	env,
	session,
}: RouteModules): void {
	process.env.NODE_ENV = "production";
	mock.module("@renown/db", () => ({ client: { collection } }));
	mock.module("@renown/env/server", () => ({ env }));
	mock.module("@renown/auth", () => ({
		auth: {
			api: { getSession: async () => withPassedStep(session()) },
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
}

interface RequestHandler {
	request(request: Request): Response | Promise<Response>;
}

/** `request`, `getJson` and `postJson` against the app, on http://renown.test. */
export function createRequests(app: RequestHandler) {
	async function request(path: string, init?: RequestInit): Promise<Response> {
		return await app.request(new Request(`http://renown.test${path}`, init));
	}
	/** A GET that must answer 200, with its JSON body. */
	async function getJson<T>(
		path: string
	): Promise<{ data: T; response: Response }> {
		const response = await request(path);
		expect(response.status).toBe(200);
		return { data: (await response.json()) as T, response };
	}
	async function postJson(
		path: string,
		body: unknown,
		headers: Record<string, string> = {}
	): Promise<Response> {
		return await request(path, {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json", ...headers },
			method: "POST",
		});
	}
	return { getJson, postJson, request };
}

/** A collection that rejects every call, as MongoDB does during an outage. */
export function createDownCollection() {
	const fail = async (): Promise<never> => {
		throw new Error("MongoDB is unavailable");
	};
	const cursor = { limit: () => cursor, sort: () => cursor, toArray: fail };
	return {
		createIndex: fail,
		deleteOne: fail,
		find: () => cursor,
		findOne: fail,
		insertOne: fail,
		updateOne: fail,
	};
}
