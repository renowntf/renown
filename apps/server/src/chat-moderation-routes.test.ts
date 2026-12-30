import { describe, expect, test } from "bun:test";
import {
	CHAT_MUTE_MAX_MINUTES,
	CHAT_REMOVED_QUOTE,
	type ChatLine,
	parseChatModAnswer,
	parseMuteRefusal,
} from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	history,
	mod,
	request,
	START,
	said,
	say,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";

// Example data only: the mercs, lines and reasons below are made up.

useChatRoutes();

const LINE_ID = "17645904000000000";

/** Every admin route of the chat, with a body it would take. */
const ADMIN_ROUTES: readonly {
	body?: unknown;
	method: "DELETE" | "GET" | "POST";
	path: string;
}[] = [
	{ method: "GET", path: "/api/renown/chat/mod" },
	{ method: "DELETE", path: `/api/renown/chat/lines/${LINE_ID}` },
	{
		body: { minutes: 10, reason: "spam", steamId: ben.steamId },
		method: "POST",
		path: "/api/renown/chat/mod/mutes",
	},
	{ method: "DELETE", path: `/api/renown/chat/mod/mutes/${ben.steamId}` },
	{ method: "POST", path: `/api/renown/chat/mod/reports/${LINE_ID}/close` },
];

function call(route: (typeof ADMIN_ROUTES)[number]): Promise<Response> {
	return request(route.path, {
		...(route.body === undefined ? {} : { body: JSON.stringify(route.body) }),
		headers: { "content-type": "application/json" },
		method: route.method,
	});
}

async function mute(
	minutes: number | null,
	reason = "Spamming the chat",
	over?: string
) {
	return await send("POST", "/api/renown/chat/mod/mutes", {
		minutes,
		over,
		reason,
		steamId: ben.steamId,
	});
}

async function modView() {
	const response = await request("/api/renown/chat/mod");
	expect(response.status).toBe(200);
	const answer = parseChatModAnswer(await response.json());
	if (!answer) {
		throw new Error("The admin view's answer has the wrong shape");
	}
	return answer;
}

describe("Chat moderation: who may", () => {
	test("every admin route answers 403 signed out", async () => {
		signIn(null);
		for (const route of ADMIN_ROUTES) {
			const response = await call(route);
			expect(`${route.method} ${route.path} ${response.status}`).toBe(
				`${route.method} ${route.path} 403`
			);
		}
		expect(database.documents("renown_chat_mutes")).toHaveLength(0);
		expect(database.documents("renown_chat_mod_log")).toHaveLength(0);
	});

	test("every admin route answers 403 for a signed-in merc who is not staff", async () => {
		signIn(ben);
		const line = await said("a line that stays");
		for (const role of [undefined, "user"] as const) {
			signIn(ada, role);
			for (const route of ADMIN_ROUTES) {
				const path = route.path.replace(LINE_ID, line.id);
				const response = await call({ ...route, path });
				expect(`${role} ${route.method} ${path} ${response.status}`).toBe(
					`${role} ${route.method} ${path} 403`
				);
			}
		}
		expect((await history()).lines).toHaveLength(1);
		expect(database.documents("renown_chat_mutes")).toHaveLength(0);
		expect(database.documents("renown_chat_mod_log")).toHaveLength(0);
	});

	test("a mod moderates the chat, and the log and the mute say who", async () => {
		signIn(mod, "mod");
		expect((await history()).me).toMatchObject({ moderator: true });
		expect((await modView()).mutes).toHaveLength(0);
		const { response } = await mute(10);
		expect(response.status).toBe(200);
		expect(database.documents("renown_chat_mod_log")[0]).toMatchObject({
			action: "mute",
			by: { id: mod.id, name: mod.name },
		});
		expect(database.documents("renown_chat_mutes")[0]).toMatchObject({
			byRole: "mod",
		});
	});

	test("the role comes from the session: a role in the body or a header changes nothing", async () => {
		signIn(ada);
		const response = await request("/api/renown/chat/mod/mutes", {
			body: JSON.stringify({
				minutes: 10,
				reason: "spam",
				role: "admin",
				steamId: ben.steamId,
			}),
			headers: { "content-type": "application/json", "x-role": "admin" },
			method: "POST",
		});
		expect(response.status).toBe(403);
		expect((await history()).me).toMatchObject({ moderator: false });
	});

	test("an admin's write from another site is refused", async () => {
		signIn(admin, "admin");
		const { response } = await send(
			"POST",
			"/api/renown/chat/mod/mutes",
			{ minutes: 10, reason: "spam", steamId: ben.steamId },
			{ origin: "https://evil.example" }
		);
		expect(response.status).toBe(403);
		expect(database.documents("renown_chat_mutes")).toHaveLength(0);
	});
});

describe("Chat moderation: mutes and bans", () => {
	test("a mute takes the words off the merc's custom title", async () => {
		const at = new Date(START);
		database.seed(
			"renown_cosmetics",
			[ada, ben].map(({ steamId }) => ({
				_id: steamId,
				bars: 0,
				createdAt: at,
				creditCount: 0,
				credited: [],
				equipped: { title: "title-custom" },
				owned: ["title-custom"],
				titleText: "Robot Repairman",
				updatedAt: at,
			}))
		);
		signIn(mod, "mod");
		expect((await mute(10)).response.status).toBe(200);
		const words = database
			.documents("renown_cosmetics")
			.map((doc) => [doc._id, doc.titleText]);
		expect(words).toEqual([
			[ada.steamId, "Robot Repairman"],
			[ben.steamId, null],
		]);
	});

	test("a muted merc cannot write until the mute ends, and sees why", async () => {
		signIn(ben);
		await said("first");
		signIn(admin, "admin");
		const given = await mute(10);
		expect(given.response.status).toBe(200);

		signIn(ben);
		advance(5000);
		const refused = await say("second");
		expect(refused.response.status).toBe(403);
		expect(refused.data.reason).toBe("muted");
		expect(refused.data.error).toBe("You are muted in chat");
		// The merc sees the role, never which admin it was.
		expect(refused.data.mute).toEqual({
			by: "Admin",
			reason: "Spamming the chat",
			until: new Date(START + 10 * 60_000).toISOString(),
		});
		expect(JSON.stringify(refused.data)).not.toContain(admin.name);
		expect((await history()).me).toMatchObject({
			mute: { by: "Admin", reason: "Spamming the chat" },
		});
		expect(database.documents("renown_chat_lines")).toHaveLength(1);

		// Everyone else writes as before.
		signIn(ada);
		await said("hello");

		signIn(ben);
		advance(10 * 60_000);
		await said("second");
		expect((await history()).me).toMatchObject({ mute: null });
	});

	test("a banned merc cannot write until an admin lifts the ban", async () => {
		signIn(admin, "admin");
		expect((await mute(null, "Slurs")).response.status).toBe(200);
		signIn(ben);
		advance(40 * 86_400_000);
		const refused = await say("hello");
		expect(refused.response.status).toBe(403);
		expect(refused.data.error).toBe("You are banned from chat");
		expect((refused.data.mute as { until: unknown }).until).toBeNull();

		signIn(admin, "admin");
		const lifted = await send(
			"DELETE",
			`/api/renown/chat/mod/mutes/${ben.steamId}`
		);
		expect(lifted.response.status).toBe(200);
		expect(
			(await send("DELETE", `/api/renown/chat/mod/mutes/${ben.steamId}`))
				.response.status
		).toBe(404);
		signIn(ben);
		await said("hello");
	});

	test("a mute that ends sooner than the one in force is refused until it names that one", async () => {
		signIn(admin, "admin");
		await mute(60);
		// Longer goes over it as before; shorter does not.
		expect((await mute(120, "Again")).response.status).toBe(200);
		const kept = database.documents("renown_chat_mutes");
		advance(1000);
		const refused = await mute(10);
		expect(refused.response.status).toBe(409);
		const standing = parseMuteRefusal(refused.data);
		expect(standing).toMatchObject({
			by: admin.name,
			reason: "Again",
			until: new Date(START + 120 * 60_000).toISOString(),
		});
		expect(database.documents("renown_chat_mutes")).toEqual(kept);
		expect(database.documents("renown_chat_mod_log")).toHaveLength(2);
		// No mute shortens a ban. The ban another moderator gave meanwhile is
		// not the standing this one saw.
		expect((await mute(null, "Slurs")).response.status).toBe(200);
		expect((await mute(60, "Spam", standing?.at)).response.status).toBe(409);
		const ban = parseMuteRefusal((await mute(60)).data);
		expect(ban?.until).toBeNull();
		expect((await mute(60, "Spam", ban?.at)).response.status).toBe(200);
		expect((await modView()).mutes[0]).toMatchObject({ reason: "Spam" });
	});

	test("a mute needs a real length, a reason and a Steam ID, and never the admin's own", async () => {
		signIn(admin, "admin");
		const bad: unknown[] = [
			{ minutes: 0, reason: "spam", steamId: ben.steamId },
			{ minutes: 1.5, reason: "spam", steamId: ben.steamId },
			{
				minutes: CHAT_MUTE_MAX_MINUTES + 1,
				reason: "spam",
				steamId: ben.steamId,
			},
			{ minutes: 10, reason: "   ", steamId: ben.steamId },
			{ minutes: 10, reason: "spam", steamId: "ben" },
			{ minutes: 10, reason: "spam", steamId: { $ne: "" } },
			{ minutes: 10, reason: "spam", steamId: admin.steamId },
			{ minutes: 10, name: "Fake", reason: "spam", steamId: ben.steamId },
		];
		for (const body of bad) {
			const { response } = await send(
				"POST",
				"/api/renown/chat/mod/mutes",
				body
			);
			expect(`${JSON.stringify(body)} ${response.status}`).toBe(
				`${JSON.stringify(body)} 400`
			);
		}
		expect(database.documents("renown_chat_mutes")).toHaveLength(0);
	});

	test("a merc who never wrote is listed by their account's name, a stranger by Steam ID", async () => {
		database.seed("user", [{ _id: cal.id, name: "<i>Example</i> Pauling" }]);
		signIn(admin, "admin");
		const stranger = "76561198000009555";
		for (const steamId of [cal.steamId, stranger]) {
			const { response } = await send("POST", "/api/renown/chat/mod/mutes", {
				minutes: 10,
				reason: "Example reason",
				steamId,
			});
			expect(response.status).toBe(200);
		}
		// A name sent in is not a known field: the request is refused.
		const named = await send("POST", "/api/renown/chat/mod/mutes", {
			minutes: 10,
			name: "Example Admin",
			reason: "Example reason",
			steamId: ben.steamId,
		});
		expect(named.response.status).toBe(400);
		const view = await modView();
		expect(
			Object.fromEntries(view.mutes.map((row) => [row.steamId, row.name]))
		).toEqual({
			[cal.steamId]: "<i>Example</i> Pauling",
			[stranger]: stranger,
		});
	});

	test("the admin view lists the mute with who gave it, and the log keeps every action", async () => {
		signIn(ben);
		await said("first");
		signIn(admin, "admin");
		await mute(60, "Spamming {red}the chat\u0007FF0000");
		const view = await modView();
		expect(view.mutes).toEqual([
			{
				at: new Date(START).toISOString(),
				by: admin.name,
				name: ben.name,
				reason: "Spamming the chat",
				steamId: ben.steamId,
				until: new Date(START + 3_600_000).toISOString(),
			},
		]);
		await send("DELETE", `/api/renown/chat/mod/mutes/${ben.steamId}`);
		const after = await modView();
		expect(after.mutes).toHaveLength(0);
		expect(after.log.map((entry) => entry.action).sort()).toEqual([
			"lift",
			"mute",
		]);
		expect(after.log.find((entry) => entry.action === "mute")).toMatchObject({
			by: { id: admin.id, name: admin.name },
			minutes: 60,
			target: { name: ben.name, steamId: ben.steamId },
		});
	});
});

describe("Chat moderation: lines and reports", () => {
	test("an admin deletes a line: it leaves the chat and the log keeps what it said", async () => {
		signIn(ben);
		const line = await said("buy cheap keys");
		signIn(ada);
		await send("POST", "/api/renown/chat/report", {
			lineId: line.id,
			reason: "spam",
		});
		signIn(admin, "admin");
		const removed = await send("DELETE", `/api/renown/chat/lines/${line.id}`, {
			reason: "Advert",
		});
		expect(removed.response.status).toBe(200);
		expect((await history()).lines).toHaveLength(0);
		expect(
			(await send("DELETE", `/api/renown/chat/lines/${line.id}`, {})).response
				.status
		).toBe(404);
		const view = await modView();
		// Deleting the line closes its report.
		expect(view.reports).toHaveLength(0);
		expect(view.log[0]).toMatchObject({
			action: "delete",
			line: { id: line.id, steamId: ben.steamId, text: "buy cheap keys" },
			reason: "Advert",
		});
	});

	test("the admin view shows a report with how many reported, never who", async () => {
		signIn(ben);
		const line = await said('<img src=x onerror="alert(1)">');
		for (const reporter of [ada, cal]) {
			signIn(reporter);
			await send("POST", "/api/renown/chat/report", {
				lineId: line.id,
				note: "<script>alert(2)</script>",
				reason: reporter === ada ? "spam" : "abuse",
			});
		}
		signIn(admin, "admin");
		const response = await request("/api/renown/chat/mod");
		expect(response.headers.get("content-type")).toContain("application/json");
		expect(response.headers.get("cache-control")).toContain("no-store");
		const raw = await response.text();
		expect(raw).not.toContain(ada.steamId);
		expect(raw).not.toContain(cal.steamId);
		const view = parseChatModAnswer(JSON.parse(raw));
		// Markup is data: it comes back as the text it was written as.
		expect(view?.reports).toEqual([
			{
				at: new Date(START).toISOString(),
				id: line.id,
				line: {
					at: new Date(START).toISOString(),
					id: line.id,
					name: ben.name,
					steamId: ben.steamId,
					text: '<img src=x onerror="alert(1)">',
				},
				lineStanding: true,
				note: "<script>alert(2)</script>",
				reasons: ["spam", "abuse"],
				reporters: 2,
			},
		]);
		await mute(60);
		expect((await modView()).reports[0]?.writer).toMatchObject({
			by: admin.name,
			reason: "Spamming the chat",
		});

		const closed = await send(
			"POST",
			`/api/renown/chat/mod/reports/${line.id}/close`
		);
		expect(closed.response.status).toBe(200);
		const after = await modView();
		expect(after.reports).toHaveLength(0);
		expect(after.log.map((entry) => entry.action)).toContain("close_report");
		// The line itself stays.
		expect((await history()).lines).toHaveLength(1);
		expect(
			(await send("POST", `/api/renown/chat/mod/reports/${line.id}/close`))
				.response.status
		).toBe(404);
	});
});

describe("Chat moderation: a removed line's words", () => {
	test("they leave the replies and the bells, and stay in the log", async () => {
		signIn(ben);
		await said("hello all");
		signIn(ada);
		const removed = await said("@ExampleGray an example of removed words");
		signIn(cal);
		const answer = await say("please do not", { replyTo: removed.id });
		const reply = answer.data.line as ChatLine;
		expect(reply.replyTo?.quote).toBe(removed.text);
		const bells = () =>
			database
				.documents("renown_notifications")
				.map((doc) => [doc.steamId, doc.body]);
		expect(bells()).toEqual([
			[ben.steamId, `${ada.name}: ${removed.text}`],
			[ada.steamId, `${cal.name}: please do not`],
		]);

		signIn(admin, "admin");
		const remove = async (id: string) =>
			(await send("DELETE", `/api/renown/chat/lines/${id}`, {})).response
				.status;
		expect(await remove(removed.id)).toBe(200);
		const { lines } = await history();
		expect(lines.map((line) => [line.text, line.replyTo?.quote])).toEqual([
			["hello all", undefined],
			["please do not", CHAT_REMOVED_QUOTE],
		]);
		expect(JSON.stringify(lines)).not.toContain("notified");
		expect(bells()).toEqual([[ada.steamId, `${cal.name}: please do not`]]);
		expect((await modView()).log[0]?.line?.text).toBe(removed.text);

		// The notice of a removed reply goes too.
		expect(await remove(reply.id)).toBe(200);
		expect(bells()).toEqual([]);
	});
});
