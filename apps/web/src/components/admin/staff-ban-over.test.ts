import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type * as FormsModule from "./admin-staff-forms";
import type * as RowsModule from "./admin-staff-ban-rows";
import type * as ApiModule from "./staff-api";

// A ban the API refused, since a longer or wider one is in force, and a lift
// that names the ban it means. Example data only.

const STANDING = {
	at: "2026-12-01T12:00:00.000Z",
	by: "Example Admin",
	expiresAt: null,
	reason: "Example",
	servers: ["*"],
};
const BAN = {
	minutes: 1440,
	reason: "Example",
	servers: ["*"],
	steamId: "76561198000000002",
};
const VIEW = {
	admins: [],
	bans: [],
	ipBans: [],
	log: [],
	servers: [],
	you: { flags: "z", name: "Example Owner", role: "owner", steamId: null },
};

const realFetch = globalThis.fetch;
let api: typeof ApiModule;
let forms: typeof FormsModule;
let rows: typeof RowsModule;
const asked: string[] = [];

function answer(url: URL, init: RequestInit): Promise<Response> {
	asked.push(`${init.method} ${url.pathname}${url.search}`);
	const body = init.body
		? (JSON.parse(String(init.body)) as { over?: string })
		: null;
	return Promise.resolve(
		body && body.over !== STANDING.at
			? Response.json(
					{ error: "A longer ban is in force.", standing: STANDING },
					{ status: 409 }
				)
			: Response.json(VIEW)
	);
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = answer as unknown as typeof fetch;
	api = await import("./staff-api");
	forms = await import("./admin-staff-forms");
	rows = await import("./admin-staff-ban-rows");
}, 30_000);

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("A ban over a longer one", () => {
	test("hands back the one in force, and goes through once it names it", async () => {
		expect(await api.banStaffTarget(BAN)).toEqual({
			result: { error: "A longer ban is in force.", ok: false, status: 409 },
			standing: STANDING,
		});
		const { result, standing } = await api.banStaffTarget({
			...BAN,
			over: STANDING.at,
		});
		expect(result.ok).toBe(true);
		expect(standing).toBeNull();
	});

	test("says what is in force", () => {
		expect(rows.banStandingWords(STANDING, String, "UTC")).toBe(
			"In force now: Permanent. Every server. By Example Admin. Reason: Example"
		);
	});
});

describe("A lift", () => {
	test("names the ban it means, when its time is known", async () => {
		asked.length = 0;
		await api.liftStaffBan(BAN.steamId, STANDING.at);
		await api.liftStaffBan(BAN.steamId, undefined);
		await api.liftStaffIpBan("ip-1", STANDING.at);
		const bans = "DELETE /api/renown/admin/staff";
		const at = `?at=${encodeURIComponent(STANDING.at)}`;
		expect(asked).toEqual([
			`${bans}/bans/${BAN.steamId}${at}`,
			`${bans}/bans/${BAN.steamId}`,
			`${bans}/ip-bans/ip-1${at}`,
		]);
	});
});

describe("The Immunity box", () => {
	test("is a whole number from 0 to 100, and empty is not 0", () => {
		expect(forms.immunityLevel("0")).toBe(0);
		expect(forms.immunityLevel("100")).toBe(100);
		for (const typed of ["", " ", "101", "-1", "1.5", "x"]) {
			expect(forms.immunityLevel(typed)).toBeNull();
		}
	});
});
