import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
	type CreatorAnswer,
	type CreatorsAnswer,
	type StaffSubmissionsAnswer,
	type SubmissionsAnswer,
	WORKSHOP_CREATORS,
	WORKSHOP_MAPS,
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
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";

// Workshop items creators send, and the public creator pages. Example data
// only: the items and the mercs are made up, and Steam is a stand-in.

const { forgetSubmitRate } = await import("./routes/creators");

const DAY = 86_400_000;
const OWN = "/api/renown/creators/submissions";
const PUBLIC = "/api/renown/creators";
const QUEUE = "/api/renown/admin/creators";
const ORIGIN = { origin: "http://localhost:3000" };
const FOREIGN = { origin: "https://example.test" };
const PICTURE = "https://images.steamusercontent.com/ugc/1/example/";
const REASON = "The bomb gets stuck at the second gate.";
const TEN_MINUTES = 600_000;

interface SteamItem {
	banned?: number;
	consumer_app_id?: number;
	creator?: string;
	preview_url?: string;
	title?: string;
	visibility?: number;
}

/** What Steam says of an item, by its id; no entry: Steam has none. */
const steamItems = new Map<string, SteamItem>();
let steamDown = false;
const realFetch = globalThis.fetch;

function answerAsSteam(body: unknown): Response {
	const id = new URLSearchParams(String(body)).get("publishedfileids[0]") ?? "";
	const item = steamItems.get(id);
	return Response.json({
		response: {
			publishedfiledetails: [
				item
					? {
							banned: 0,
							consumer_app_id: 440,
							creator: ada.steamId,
							preview_url: PICTURE,
							publishedfileid: id,
							result: 1,
							title: `Example map ${id}`,
							visibility: 0,
							...item,
						}
					: { publishedfileid: id, result: 9 },
			],
		},
	});
}

useChatRoutes();
beforeEach(() => {
	forgetSubmitRate();
	steamItems.clear();
	steamDown = false;
	globalThis.fetch = (async (
		input: Request | URL | string,
		init?: RequestInit
	) => {
		const url = String(input instanceof Request ? input.url : input);
		// Names and pictures are not part of these tests: Steam names nobody.
		if (steamDown || !url.includes("GetPublishedFileDetails")) {
			return new Response("{}", { status: 503 });
		}
		return answerAsSteam(init?.body);
	}) as typeof fetch;
	signIn(ada);
});
afterAll(() => {
	globalThis.fetch = realFetch;
});

const linkOf = (id: string) =>
	`https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`;
const submit = (id: string, more: Record<string, unknown> = {}) =>
	send("POST", OWN, { link: linkOf(id), ...more }, ORIGIN);
const answer = (id: string, accept: boolean, reason = REASON) =>
	send("POST", `${QUEUE}/${id}/answer`, { accept, reason }, ORIGIN);
const stored = () => database.documents("renown_workshop_submissions");

async function read<T>(path: string): Promise<T> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
}

describe("a creator sends a Workshop item", () => {
	test("needs a sign-in, a Steam account and Renown's own page", async () => {
		steamItems.set("9100000001", {});
		const link = linkOf("9100000001");
		const foreign = await send("POST", OWN, { link }, FOREIGN);
		expect(foreign.response.status).toBe(403);
		signIn(noSteam);
		expect((await request(OWN)).status).toBe(409);
		expect((await submit("9100000001")).response.status).toBe(409);
		signIn(null);
		expect((await request(OWN)).status).toBe(401);
		expect((await submit("9100000001")).response.status).toBe(401);
		expect(stored()).toHaveLength(0);
	});

	test("Steam says what it is called, whatever the browser sends", async () => {
		steamItems.set("9100000001", {});
		const { data, response } = await submit("9100000001", {
			missions: "https://example.test/missions",
			status: "accepted",
			title: "Another name",
		});
		expect(response.status).toBe(201);
		const { steamId, submissions } = data as unknown as SubmissionsAnswer;
		expect(steamId).toBe(ada.steamId);
		expect(submissions).toEqual([
			{
				answeredAt: null,
				id: "9100000001-1",
				image: PICTURE,
				missions: "https://example.test/missions",
				reason: "",
				sentAt: submissions[0]?.sentAt ?? "",
				status: "open",
				title: "Example map 9100000001",
				workshopId: "9100000001",
			},
		]);
		signIn(ben);
		expect((await read<SubmissionsAnswer>(OWN)).submissions).toEqual([]);
	});

	test("only the account that published it can send it", async () => {
		steamItems.set("9100000001", { creator: ben.steamId });
		expect((await submit("9100000001")).response.status).toBe(409);
		expect(stored()).toHaveLength(0);
	});

	test("an item Steam does not show to everybody is refused", async () => {
		steamItems.set("9100000001", { visibility: 2 });
		steamItems.set("9100000002", { banned: 1 });
		steamItems.set("9100000003", { consumer_app_id: 730 });
		for (const id of ["9100000001", "9100000002", "9100000003", "9100000004"]) {
			expect((await submit(id)).response.status).toBe(400);
		}
		const elsewhere = { link: "https://example.test/?id=9100000001" };
		expect((await send("POST", OWN, elsewhere, ORIGIN)).response.status).toBe(
			400
		);
		expect(stored()).toHaveLength(0);
	});

	test("nothing is kept while Steam does not answer", async () => {
		steamItems.set("9100000001", {});
		steamDown = true;
		expect((await submit("9100000001")).response.status).toBe(503);
		expect(stored()).toHaveLength(0);
		steamDown = false;
		expect((await submit("9100000001")).response.status).toBe(201);
	});

	test("a map of the catalog is not sent again", async () => {
		const id = WORKSHOP_MAPS[0]?.workshopId ?? "";
		steamItems.set(id, {});
		expect((await submit(id)).response.status).toBe(409);
	});

	test("two sent at once are one", async () => {
		steamItems.set("9100000001", {});
		const sent = await Promise.all([
			submit("9100000001"),
			submit("9100000001"),
		]);
		expect(sent.map((each) => each.response.status).sort()).toEqual([201, 409]);
		expect(stored()).toHaveLength(1);
		expect((await submit("9100000001")).response.status).toBe(409);
	});

	test("five wait at most", async () => {
		const ids = [1, 2, 3, 4, 5, 6].map((n) => `910000000${n}`);
		for (const id of ids) {
			steamItems.set(id, {});
		}
		for (const id of ids.slice(0, 5)) {
			expect((await submit(id)).response.status).toBe(201);
		}
		expect((await submit("9100000006")).response.status).toBe(409);
		expect(stored()).toHaveLength(5);
	});

	test("more than ten tries in ten minutes are slowed down", async () => {
		for (let turn = 0; turn < 10; turn += 1) {
			expect((await submit("9100000009")).response.status).toBe(400);
		}
		expect((await submit("9100000009")).response.status).toBe(429);
		advance(TEN_MINUTES + 1000);
		expect((await submit("9100000009")).response.status).toBe(400);
	});

	test("a declined item can come back after a week", async () => {
		steamItems.set("9100000001", {});
		await submit("9100000001");
		signIn(admin, "admin");
		expect((await answer("9100000001-1", false)).response.status).toBe(200);
		signIn(ada);
		expect((await submit("9100000001")).response.status).toBe(409);
		advance(7 * DAY - 1000);
		expect((await submit("9100000001")).response.status).toBe(409);
		advance(2000);
		expect((await submit("9100000001")).response.status).toBe(201);
		const { submissions } = await read<SubmissionsAnswer>(OWN);
		expect(submissions.map((each) => [each.id, each.status])).toEqual([
			["9100000001-2", "open"],
			["9100000001-1", "declined"],
		]);
		expect(submissions[1]?.reason).toBe(REASON);
	});
});

describe("staff answer an item", () => {
	beforeEach(async () => {
		steamItems.set("9100000001", {});
		await submit("9100000001", { missions: "https://example.test/missions" });
	});

	test("only staff read the queue and answer", async () => {
		expect((await request(QUEUE)).status).toBe(403);
		expect((await answer("9100000001-1", true)).response.status).toBe(403);
		// A guest gets the merc's answer, as on every staff route.
		signIn(null);
		expect((await request(QUEUE)).status).toBe(403);
		signIn(admin, "admin");
		const foreign = await send(
			"POST",
			`${QUEUE}/9100000001-1/answer`,
			{ accept: true, reason: "" },
			FOREIGN
		);
		expect(foreign.response.status).toBe(403);
		expect(stored()[0]?.status).toBe("open");
	});

	test("a mod accepts it, once, and the creator is told once", async () => {
		signIn(mod, "mod");
		const waiting = await read<StaffSubmissionsAnswer>(QUEUE);
		expect(waiting.waiting).toBe(1);
		expect(waiting.submissions[0]).toMatchObject({
			mayAnswer: true,
			missions: "https://example.test/missions",
			name: ada.name,
			steamId: ada.steamId,
		});
		const answers = await Promise.all([
			answer("9100000001-1", true, ""),
			answer("9100000001-1", false),
		]);
		expect(answers.map((each) => each.response.status).sort()).toEqual([
			200, 409,
		]);
		expect((await answer("9100000001-1", true)).response.status).toBe(409);
		expect(
			database
				.documents("renown_notifications")
				.filter((entry) => entry.steamId === ada.steamId)
		).toHaveLength(1);
		const answered = await read<StaffSubmissionsAnswer>(
			`${QUEUE}?show=answered`
		);
		expect(answered.waiting).toBe(0);
		expect(answered.submissions).toHaveLength(1);
		expect(answered.submissions[0]?.answeredBy).toBe(mod.name);
	});

	test("a decline needs a reason, and an unknown item is a 404", async () => {
		signIn(admin, "admin");
		expect((await answer("9100000001-1", false, "")).response.status).toBe(400);
		expect((await answer("9100000099-1", true)).response.status).toBe(404);
		expect((await answer("nothing", true)).response.status).toBe(404);
		expect(stored()[0]?.status).toBe("open");
	});

	test("nobody answers their own", async () => {
		steamItems.set("9100000002", { creator: admin.steamId });
		signIn(admin, "admin");
		expect((await submit("9100000002")).response.status).toBe(201);
		const { submissions } = await read<StaffSubmissionsAnswer>(QUEUE);
		expect(
			submissions.find((each) => each.id === "9100000002-1")?.mayAnswer
		).toBe(false);
		expect((await answer("9100000002-1", true)).response.status).toBe(409);
	});
});

describe("a queue longer than a page", () => {
	test("is read to its end, every one once", async () => {
		// Two at each moment, so a page can end between them.
		const rows = Array.from({ length: 121 }, (_, n) => ({
			_id: `${9_200_000_000 + n}-1`,
			answeredAt: null,
			answeredBy: null,
			face: null,
			image: null,
			missions: null,
			n: 1,
			name: ada.name,
			reason: "",
			sentAt: new Date(1_700_000_000_000 + Math.floor(n / 2) * 1000),
			status: "open",
			steamId: ada.steamId,
			title: `Example map ${n}`,
			userId: ada.id,
			workshopId: String(9_200_000_000 + n),
		}));
		database.seed("renown_workshop_submissions", rows.toReversed());
		signIn(mod, "mod");
		const seen: string[] = [];
		let next: string | null = "";
		while (next !== null && seen.length <= rows.length) {
			const page: StaffSubmissionsAnswer = await read<StaffSubmissionsAnswer>(
				`${QUEUE}?limit=50&after=${encodeURIComponent(next)}`
			);
			seen.push(...page.submissions.map((each) => each.id));
			next = page.next ?? null;
		}
		expect(seen).toEqual(rows.map((row) => row._id));
	});
});

describe("the public creator pages", () => {
	const [known] = WORKSHOP_CREATORS;

	test("an accepted item is on its creator's page, with nothing private", async () => {
		steamItems.set("9100000001", {});
		await submit("9100000001", { missions: "https://example.test/missions" });
		signIn(null);
		expect(await read<CreatorAnswer>(`${PUBLIC}/${ada.steamId}`)).toEqual({
			creator: null,
		});
		signIn(admin, "admin");
		await answer("9100000001-1", true, "Welcome.");
		signIn(null);
		const { creator } = await read<CreatorAnswer>(`${PUBLIC}/${ada.steamId}`);
		expect(creator).toEqual({
			avatar: null,
			items: [
				{
					image: PICTURE,
					title: "Example map 9100000001",
					workshopId: "9100000001",
				},
			],
			maps: [],
			missions: [],
			name: creator?.name ?? "",
			steamId: ada.steamId,
		});
		const { creators } = await read<CreatorsAnswer>(PUBLIC);
		expect(creators.find((each) => each.steamId === ada.steamId)).toMatchObject(
			{ items: 1, maps: 0, missions: 0 }
		);
		expect(creators).toHaveLength(WORKSHOP_CREATORS.length + 1);
		const text = JSON.stringify({ creator, creators });
		for (const secret of ["Welcome.", "example.test", ada.id, admin.name]) {
			expect(text).not.toContain(secret);
		}
	});

	test("a catalog creator has a page without ever signing in", async () => {
		signIn(null);
		const { creator } = await read<CreatorAnswer>(
			`${PUBLIC}/${known?.steamId}`
		);
		expect(creator?.name).toBe(known?.name ?? "");
		expect(creator?.maps).toEqual((known?.maps ?? []).map((map) => map.id));
		expect((await request(`${PUBLIC}/nobody`)).status).toBe(400);
	});

	test("their own Book learns which maps they made", async () => {
		database.seed("account", [
			{
				accountId: known?.steamId ?? "",
				providerId: "steam",
				userId: "creator-merc",
			},
		]);
		signIn({ id: "creator-merc", name: "Example Creator" });
		const me = await read<{ profile?: { madeMaps?: string[] } }>(
			"/api/renown/me"
		);
		expect(me.profile?.madeMaps).toEqual(
			(known?.maps ?? []).map((map) => map.id)
		);
	});
});
