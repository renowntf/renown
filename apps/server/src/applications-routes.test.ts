import { beforeEach, describe, expect, test } from "bun:test";
import {
	type ApplicationsAnswer,
	DEFAULT_APPLICATION_LIMITS,
	type StaffApplicationsAnswer,
} from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	mod,
	noSteam,
	request,
	START,
	send,
	signIn,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";

// Applications to become a moderator or a creator. Example data only: every
// name, Steam ID and word is made up.

const DAY = 86_400_000;
const OWN = "/api/renown/applications";
const QUEUE = "/api/renown/admin/applications";
const ORIGIN = { origin: "http://localhost:3000" };
const FOREIGN = { origin: "https://example.test" };
const TEXT = "I am online most evenings and I moderated a chat for two years.";
const MOD = { role: "mod", text: TEXT };
const CREATOR = {
	role: "creator",
	text: TEXT,
	work: "https://example.test/maps",
};

/** A merc with these hours, a 200 days old account and no ban. */
function seedMerc(merc: TestMerc, hours = 50) {
	database.seed("user", [
		{ _id: merc.id, createdAt: new Date(START - 200 * DAY) },
	]);
	database.seed("renown_server_progress", [
		{
			serverId: "example-01",
			stats: { timePlayedSeconds: hours * 3600 },
			steamId: merc.steamId,
			syncedAt: new Date(START),
			xp: 0,
		},
	]);
}

useChatRoutes();
beforeEach(() => {
	seedMerc(ada);
	signIn(ada);
});

const apply = (body: unknown = MOD) => send("POST", OWN, body, ORIGIN);
const answer = (id: string, accept: boolean, reason = "Not this time") =>
	send("POST", `${QUEUE}/${id}/answer`, { accept, reason }, ORIGIN);
const stored = () => database.documents("renown_applications");

async function own(): Promise<ApplicationsAnswer> {
	const response = await request(OWN);
	expect(response.status).toBe(200);
	return (await response.json()) as ApplicationsAnswer;
}

async function queue(query = ""): Promise<StaffApplicationsAnswer> {
	const response = await request(`${QUEUE}${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as StaffApplicationsAnswer;
}

const stateOf = async (role: string) =>
	(await own()).roles.find((each) => each.role === role)?.state.kind;

describe("a merc's own applications", () => {
	test("need a sign-in, a Steam account and Renown's own page", async () => {
		const foreign = await send("POST", OWN, MOD, FOREIGN);
		expect(foreign.response.status).toBe(403);
		signIn(noSteam);
		expect((await request(OWN)).status).toBe(409);
		signIn(null);
		expect((await request(OWN)).status).toBe(401);
		expect((await apply()).response.status).toBe(401);
		expect(stored()).toHaveLength(0);
	});

	test("the page checks the needs against what the server knows", async () => {
		const { applications, roles } = await own();
		expect(applications).toEqual([]);
		expect(roles.map((each) => [each.role, each.state.kind])).toEqual([
			["mod", "ready"],
			["creator", "ready"],
		]);
		expect(roles[0]?.checks).toEqual([
			{ have: 50, key: "hours", met: true, need: 20 },
			{ have: 200, key: "account", met: true, need: 30 },
			{ have: 90, key: "bans", met: true, need: 90 },
		]);
	});

	test("a need that is not met refuses the form, whatever it says", async () => {
		seedMerc(ben, 5);
		signIn(ben);
		expect(await stateOf("mod")).toBe("needs");
		const { response } = await apply({
			...MOD,
			checks: [],
			playedSeconds: 9_999_999,
		});
		expect(response.status).toBe(409);
		expect(stored()).toHaveLength(0);
	});

	test("a ban in force, and one that ended lately, refuse it too", async () => {
		database.seed("renown_staff_bans", [
			{ _id: ada.steamId, expiresAt: null, steamId: ada.steamId },
		]);
		expect((await apply()).response.status).toBe(409);
		database.clear();
		useSteam(ada);
		seedMerc(ada);
		database.seed("renown_staff_bans", [
			{
				_id: ada.steamId,
				expiresAt: new Date(START - 10 * DAY),
				steamId: ada.steamId,
			},
		]);
		expect((await apply()).response.status).toBe(409);
		expect(stored()).toHaveLength(0);
	});

	test("a form that is not whole is a 400", async () => {
		expect((await apply({ role: "mod", text: "me" })).response.status).toBe(
			400
		);
		expect((await apply({ role: "creator", text: TEXT })).response.status).toBe(
			400
		);
	});

	test("two sent at once are one application", async () => {
		const sent = await Promise.all([apply(), apply(), apply(CREATOR)]);
		expect(sent.map((each) => each.response.status).sort()).toEqual([
			201, 409, 409,
		]);
		expect(stored()).toHaveLength(1);
		expect((await apply(CREATOR)).response.status).toBe(409);
		expect(await stateOf("creator")).toBe("pending");
	});

	test("nobody else reads it", async () => {
		await apply();
		seedMerc(ben);
		signIn(ben);
		expect((await own()).applications).toEqual([]);
		expect((await request(QUEUE)).status).toBe(403);
	});
});

/** Links the merc's Steam account again after a clear. */
function useSteam(merc: TestMerc) {
	database.seed("account", [
		{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
	]);
}

describe("staff's answer", () => {
	const ID = `${ada.steamId}-1`;

	test("tells the merc once, and a second answer changes nothing", async () => {
		await apply();
		signIn(admin, "admin");
		const both = await Promise.all([
			answer(ID, false, "Too few evenings"),
			answer(ID, true, "Welcome"),
		]);
		expect(both.map((each) => each.response.status).sort()).toEqual([200, 409]);
		const [entry] = (await queue("?show=answered")).applications;
		expect((await answer(ID, true)).response.status).toBe(409);
		expect((await queue("?show=answered")).applications).toEqual([
			entry as NonNullable<typeof entry>,
		]);
		const told = database
			.documents("renown_notifications")
			.filter((each) => each.steamId === ada.steamId);
		expect(told).toHaveLength(1);
		// The press on it opens the role it is about.
		expect(told[0]?.link).toBe(`/apply?role=${entry?.role}`);
		signIn(ada);
		const [mine] = (await own()).applications;
		expect(mine?.reason).toBe(entry?.reason as string);
		expect(mine?.status).toBe(entry?.status);
		// Who answered stays with staff.
		expect(JSON.stringify(mine)).not.toContain(admin.name);
	});

	test("an accepted one gives no role", async () => {
		await apply();
		const before = JSON.stringify(database.documents("user"));
		signIn(admin, "admin");
		expect((await answer(ID, true, "")).response.status).toBe(200);
		expect(JSON.stringify(database.documents("user"))).toBe(before);
	});

	test("a decline says why", async () => {
		await apply();
		signIn(admin, "admin");
		expect((await answer(ID, false, " ")).response.status).toBe(400);
		expect((await queue()).waiting).toBe(1);
	});

	test("starts the waiting time, then they may send the next", async () => {
		await apply();
		signIn(admin, "admin");
		await answer(ID, false);
		signIn(ada);
		expect(await stateOf("mod")).toBe("waiting");
		expect(await stateOf("creator")).toBe("ready");
		expect((await apply()).response.status).toBe(409);
		advance(DEFAULT_APPLICATION_LIMITS.mod.waitDays * DAY);
		expect((await apply()).response.status).toBe(201);
		expect(stored().map((each) => each._id)).toEqual([ID, `${ada.steamId}-2`]);
	});

	test("a mod answers a creator, not a moderator", async () => {
		await apply();
		signIn(mod, "mod");
		expect((await queue()).applications[0]?.mayAnswer).toBe(false);
		expect((await answer(ID, true)).response.status).toBe(403);
		seedMerc(ben);
		signIn(ben);
		await apply(CREATOR);
		signIn(mod, "mod");
		expect((await answer(`${ben.steamId}-1`, true)).response.status).toBe(200);
		expect((await queue()).applications.map((each) => each.id)).toEqual([ID]);
	});

	test("nobody answers their own", async () => {
		seedMerc(admin);
		signIn(admin, "admin");
		await apply(CREATOR);
		expect((await answer(`${admin.steamId}-1`, true)).response.status).toBe(
			409
		);
		expect((await queue()).applications[0]?.status).toBe("open");
	});

	test("an id that is none is a 404", async () => {
		signIn(admin, "admin");
		expect((await answer("nope", true)).response.status).toBe(404);
		expect((await answer(ID, true)).response.status).toBe(404);
	});
});

describe("a queue longer than a page", () => {
	const ROWS = 121;
	const idOf = (n: number, answered: boolean) =>
		`765611981${answered ? 1 : 0}${String(n).padStart(7, "0")}-1`;

	/** Two at each moment, so a page can end between them. */
	const row = (n: number, answered: boolean) => {
		const at = new Date(START + Math.floor(n / 2) * 1000);
		const id = idOf(n, answered);
		return {
			_id: id,
			answeredAt: answered ? at : null,
			answeredBy: answered ? { id: mod.id, name: mod.name } : null,
			checks: [],
			image: null,
			n: 1,
			name: `Example ${n}`,
			reason: "",
			role: "creator",
			sentAt: at,
			status: answered ? "accepted" : "open",
			steamId: id.slice(0, 17),
			text: TEXT,
			userId: `example-${n}`,
			work: null,
		};
	};

	async function everyPage(show: string): Promise<string[]> {
		const seen: string[] = [];
		let next: string | null = "";
		while (next !== null && seen.length <= ROWS) {
			const page: StaffApplicationsAnswer = await queue(
				`?show=${show}&limit=50&after=${encodeURIComponent(next)}`
			);
			seen.push(...page.applications.map((each) => each.id));
			next = page.next ?? null;
		}
		return seen;
	}

	test("is read to its end, every one once", async () => {
		const numbers = Array.from({ length: ROWS }, (_, n) => n);
		database.seed(
			"renown_applications",
			numbers.flatMap((n) => [row(ROWS - 1 - n, false), row(n, true)])
		);
		signIn(mod, "mod");
		expect(await everyPage("waiting")).toEqual(
			numbers.map((n) => idOf(n, false))
		);
		expect(await everyPage("answered")).toEqual(
			numbers.map((n) => idOf(n, true)).reverse()
		);
	});
});

describe("the limits", () => {
	const PATH = `${QUEUE}/limits`;
	const limits = { ...DEFAULT_APPLICATION_LIMITS.mod, hours: 60 };
	/** `from` is what the page showed. */
	const save = (
		body: Record<string, unknown>,
		from: unknown = DEFAULT_APPLICATION_LIMITS.mod
	) => send("POST", PATH, { ...body, from }, ORIGIN);

	test("an admin sets one role's, and the page asks for them", async () => {
		signIn(admin, "admin");
		const { data, response } = await save({ limits, role: "mod" });
		expect(response.status).toBe(200);
		expect(data.limits).toEqual({
			creator: DEFAULT_APPLICATION_LIMITS.creator,
			mod: limits,
		});
		signIn(ada);
		expect(await stateOf("mod")).toBe("needs");
		expect(await stateOf("creator")).toBe("ready");
	});

	test("a shut role takes none", async () => {
		signIn(admin, "admin");
		await save({ limits: { ...limits, hours: 1, open: false }, role: "mod" });
		signIn(ada);
		expect(await stateOf("mod")).toBe("closed");
		expect((await apply()).response.status).toBe(409);
	});

	test("a save from an old copy of the page is refused, role by role", async () => {
		signIn(admin, "admin");
		await save({ limits, role: "mod" });
		advance(1000);
		const mine = { ...DEFAULT_APPLICATION_LIMITS.mod, banDays: 5 };
		const stale = await save({ limits: mine, role: "mod" });
		expect(stale.response.status).toBe(409);
		expect(stale.data.error).toBe(
			"Somebody changed these limits after you opened this page. Nothing was saved. Look at what is set now, then make your change."
		);
		const old = await save({ limits: mine, role: "mod" }, null);
		expect(old.response.status).toBe(409);
		expect(database.documents("renown_application_limits")[0]?.mod).toEqual(
			limits
		);
		// The other role is not in the way, and a newer copy saves.
		const { creator } = DEFAULT_APPLICATION_LIMITS;
		const other = { ...creator, hours: 3 };
		const saved = await save({ limits: other, role: "creator" }, creator);
		expect(saved.response.status).toBe(200);
		expect((await save({ limits: mine, role: "mod" }, limits)).data).toEqual(
			expect.objectContaining({ limits: { creator: other, mod: mine } })
		);
	});

	test("both roles saved at the same moment are both kept", async () => {
		signIn(admin, "admin");
		await save({ limits, role: "mod" });
		advance(1000);
		const { creator } = DEFAULT_APPLICATION_LIMITS;
		await Promise.all([
			save({ limits: { ...limits, hours: 70 }, role: "mod" }, limits),
			save({ limits: { ...creator, hours: 3 }, role: "creator" }, creator),
		]);
		expect(database.documents("renown_application_limits")[0]).toMatchObject({
			creator: { hours: 3 },
			mod: { hours: 70 },
		});
	});

	test("a mod reads them only, and a wrong number is a 400", async () => {
		signIn(mod, "mod");
		expect((await request(PATH)).status).toBe(200);
		expect((await save({ limits, role: "mod" })).response.status).toBe(403);
		signIn(admin, "admin");
		expect(
			(await save({ limits: { ...limits, hours: -1 }, role: "mod" })).response
				.status
		).toBe(400);
		expect((await save({ limits, role: "admin" })).response.status).toBe(400);
	});
});
