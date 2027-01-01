import { beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Tracing a player's problem end to end (routes/trace*.ts): the site's error
// catcher and report form, the game server's batches and !report, and the
// staff search that ties a report to its requests, match and stack. Example
// data only: the accounts, ids and servers below are made up.

useRenownRoutes();

// After the harness: these load the env and the database it mocks.
const { clearTraceLimiters } = await import("./routes/trace");
const { TICKETS, TICKET_MESSAGES } = await import("./tickets/ticket-store");
const { TRACE_EVENTS } = await import("./trace/trace-store");

const ADMIN = {
	user: { id: "trace-admin-1", name: "Example Admin", role: "admin" },
};
const MERC = { user: { id: "trace-merc-1", name: "Example Merc" } };
const STEAM = "76561197960287930";
const REQUEST = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ERROR = "E-7KQ2M9XD";
const MATCH = "mvm_coaltown-1765700000";
const OWN = { origin: "http://localhost:3000" };
const GAME = { authorization: `Bearer ${syncToken}` };

function beacon(body: unknown, headers: Record<string, string> = OWN) {
	return request("/api/renown/trace/client", {
		body: JSON.stringify(body),
		headers: { "content-type": "text/plain;charset=UTF-8", ...headers },
		method: "POST",
	});
}

const siteError = {
	breadcrumbs: [{ at: 1, text: "click Queue up", type: "click" }],
	build: { commit: "a".repeat(40), version: "2026.12.14" },
	client: {
		ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0",
		viewport: "1440x900",
	},
	errorId: ERROR,
	kind: "render",
	message: "Cannot read properties of undefined (reading 'wave')",
	requestIds: [REQUEST],
	route: "/play",
	source: "renown-web",
	stack:
		"TypeError: x\n    at https://renown.tf/_next/static/chunks/a.js:1:200",
	url: "https://renown.tf/play?token=hidden",
};

async function stored(filter: Record<string, unknown>) {
	return (await database
		.collection(TRACE_EVENTS)
		.find(filter)
		.toArray()) as Record<string, unknown>[];
}

async function search(q: string) {
	setSession(ADMIN);
	const answer = await request(
		`/api/renown/admin/trace?q=${encodeURIComponent(q)}`
	);
	expect(answer.status).toBe(200);
	return (await answer.json()) as {
		events: {
			event?: string;
			kind: string;
			map?: string;
			reportId?: string;
		}[];
	};
}

describe("Tracing", () => {
	beforeEach(() => {
		clearTraceLimiters();
		setSession(null);
	});

	test("every answer carries a request id, the caller's when sane", async () => {
		const own = await request("/api/renown/tunables", {
			headers: { "x-request-id": REQUEST },
		});
		expect(own.headers.get("x-request-id")).toBe(REQUEST);
		const fresh = await request("/api/renown/tunables", {
			headers: { "x-request-id": "bad id!" },
		});
		expect(fresh.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
	});

	test("a site error is kept with its stack, steps, build and player", async () => {
		setSession(MERC);
		const answer = await beacon(siteError);
		expect(answer.status).toBe(204);
		const [event] = await stored({ errorId: ERROR });
		expect(event).toMatchObject({
			event: "render",
			kind: "web",
			level: "error",
			path: "/play",
			source: "renown-web",
			userId: MERC.user.id,
		});
		expect(event?.client).toMatchObject({ browser: "Chrome", os: "Windows" });
		expect(JSON.stringify(event)).not.toContain("hidden");
	});

	test("another site's error is kept without the player's session", async () => {
		setSession(MERC);
		const answer = await beacon(
			{ ...siteError, errorId: "E-AAAAAAAA", source: "aot-site" },
			{ origin: "https://aot.titan.tf" }
		);
		expect(answer.status).toBe(204);
		const [event] = await stored({ errorId: "E-AAAAAAAA" });
		expect(event?.userId).toBeUndefined();
	});

	test("an error loop stops at the limit", async () => {
		const answers = [];
		for (let index = 0; index < 22; index++) {
			answers.push(
				(await beacon({ ...siteError, errorId: "E-BBBBBBBB" })).status
			);
		}
		expect(answers.every((status) => status === 204)).toBe(true);
		expect((await stored({ errorId: "E-BBBBBBBB" })).length).toBe(20);
	});

	test("a site report gets an id that finds its error and requests", async () => {
		setSession(MERC);
		await beacon(siteError);
		const answer = await postJson(
			"/api/renown/reports",
			{
				category: "bug",
				errorId: ERROR,
				requestIds: [REQUEST],
				route: "/play",
				text: "The page broke when I queued",
			},
			OWN
		);
		expect(answer.status).toBe(201);
		const { reportId } = (await answer.json()) as { reportId: string };
		expect(reportId).toMatch(/^R-[2-9A-Z]{8}$/);
		const { events } = await search(reportId.toLowerCase());
		expect(events.map((event) => event.kind)).toContain("web");
		expect(events.find((event) => event.kind === "report")?.reportId).toBe(
			reportId
		);
	});

	describe("a report sent again", () => {
		const id = "00000000-0000-4000-8000-000000000443";
		const text = "The coin did not arrive";
		const sendReport = async (words: string) => {
			const answer = await postJson(
				"/api/renown/reports",
				{ category: "reward", id, text: words },
				OWN
			);
			expect(answer.status).toBe(201);
			return (await answer.json()) as { reportId: string; ticket: number };
		};
		const texts = () =>
			database.documents(TICKET_MESSAGES).map((message) => message.text);

		beforeEach(() => {
			database.seed(TICKETS, []);
			database.seed(TICKET_MESSAGES, []);
			setSession(MERC);
		});

		test("is the same report and the same ticket", async () => {
			const first = await sendReport(text);
			expect(await sendReport(text)).toEqual(first);
			expect(database.documents(TICKETS)).toHaveLength(1);
			expect(texts()).toEqual([text]);
			expect(await stored({ reportId: first.reportId })).toHaveLength(1);
		});

		test("at the same moment is one ticket too", async () => {
			const [one, two] = await Promise.all([
				sendReport(text),
				sendReport(text),
			]);
			expect(one).toEqual(two);
			expect(database.documents(TICKETS)).toHaveLength(1);
		});

		test("with other words keeps both in the one ticket", async () => {
			const first = await sendReport(text);
			const more = `${text}, and it is a day now`;
			expect(await sendReport(more)).toEqual(first);
			expect(await sendReport(more)).toEqual(first);
			expect(database.documents(TICKETS)).toHaveLength(1);
			expect(texts()).toEqual([text, more]);
		});

		test("a guest's report is not the merc's with the same id", async () => {
			const first = await sendReport(text);
			setSession(null);
			const guest = await sendReport(text);
			expect(guest.ticket).not.toBe(first.ticket);
			expect(await sendReport(text)).toEqual(guest);
			expect(database.documents(TICKETS)).toHaveLength(2);
		});
	});

	test("the sixth report in a row is refused, whatever is in it", async () => {
		setSession(MERC);
		const send = (body: unknown) =>
			postJson("/api/renown/reports", body, OWN).then(({ status }) => status);
		const good = { category: "bug", text: "The page broke" };
		// One with nothing in it is no report, and does not count.
		expect(await send({ category: "bug", text: "" })).toBe(400);
		for (let index = 0; index < 5; index++) {
			expect(await send(good)).toBe(201);
		}
		expect(await send(good)).toBe(429);
		expect(await send({ category: "bug", text: "" })).toBe(429);
	});

	test("an empty report is refused", async () => {
		const answer = await postJson(
			"/api/renown/reports",
			{ category: "bug", text: "" },
			OWN
		);
		expect(answer.status).toBe(400);
	});

	test("a game server batch and !report land on the player's timeline", async () => {
		const now = Math.floor(Date.now() / 1000);
		const batch = await postJson(
			"/api/renown/server-trace",
			{
				events: [
					{
						at: now,
						event: "match_start",
						map: "mvm_decoy",
						matchId: MATCH,
					},
					{ at: now, data: { xp: 40 }, event: "reward", steamId: STEAM },
					{ at: now - 3 * 86_400, event: "wave_end" },
				],
				lines: [
					{
						file: "errors_20261214.log",
						text: "L 12/14/2026 - Exception reported: bad index",
					},
				],
				map: "mvm_coaltown",
				matchId: MATCH,
				serverId: "teufort-01",
			},
			GAME
		);
		expect(batch.status).toBe(200);
		expect(await batch.json()).toEqual({ kept: 3 });
		const report = await postJson(
			"/api/renown/server-report",
			{
				map: "mvm_coaltown",
				matchId: MATCH,
				serverId: "teufort-01",
				steamId: STEAM,
				text: "no xp after wave 3",
			},
			GAME
		);
		expect(report.status).toBe(201);
		const player = await search("STEAM_0:0:11101");
		expect(player.events.map((event) => event.event).sort()).toEqual([
			"game_report",
			"reward",
		]);
		const match = await search(MATCH);
		expect(match.events.length).toBe(4);
		const maps = Object.fromEntries(
			match.events.map((event) => [event.event, event.map])
		);
		expect(maps.match_start).toBe("mvm_decoy");
		expect(maps.game_report).toBe("mvm_coaltown");
	});

	test("a !report sent again with its id is one report", async () => {
		database.seed(TICKETS, []);
		database.seed(TICKET_MESSAGES, []);
		database.seed(TRACE_EVENTS, []);
		const send = async (fields: Record<string, unknown>) => {
			const answer = await postJson(
				"/api/renown/server-report",
				{
					map: "mvm_coaltown",
					serverId: "teufort-01",
					steamId: STEAM,
					text: "no xp after wave 3",
					...fields,
				},
				GAME
			);
			expect(answer.status).toBe(201);
			return (await answer.json()) as { reportId: string; ticket: number };
		};
		const id = "6b3f0a1c00112233445566aa";
		const first = await send({ id });
		expect(await send({ id })).toEqual(first);
		expect(database.documents(TICKETS)).toHaveLength(1);
		expect(database.documents(TICKET_MESSAGES)).toHaveLength(1);
		expect(await stored({ event: "game_report" })).toHaveLength(1);

		// Another merc's report is their own, whatever its id.
		const other = await send({ id, steamId: "76561197960287931" });
		expect(other.ticket).not.toBe(first.ticket);
		// An older plugin sends no id: each send is a report.
		const plain = await send({});
		expect((await send({})).ticket).not.toBe(plain.ticket);
		expect(database.documents(TICKETS)).toHaveLength(4);
	});

	test("what waited past a map change keeps its own map and no other run", async () => {
		const run = "mvm_example-1765700500";
		const batch = await postJson(
			"/api/renown/server-trace",
			{
				events: [
					{
						at: Math.floor(Date.now() / 1000),
						event: "map_end",
						map: "mvm_last",
					},
				],
				lines: [
					{ file: "errors_20261230.log", map: "mvm_last", text: "last map" },
					{ file: "errors_20261230.log", map: "mvm_example", text: "this map" },
					{ file: "errors_20261230.log", text: "an older plugin" },
				],
				map: "mvm_example",
				matchId: run,
				serverId: "teufort-01",
			},
			GAME
		);
		expect(await batch.json()).toEqual({ kept: 4 });
		const last = await stored({ map: "mvm_last" });
		expect(last.map((event) => event.event).sort()).toEqual([
			"map_end",
			"plugin_error",
		]);
		expect(last.every((event) => event.matchId === undefined)).toBe(true);
		const messages = (await stored({ matchId: run })).map(
			(event) => event.message
		);
		expect(messages.sort()).toEqual(["an older plugin", "this map"]);
	});

	test("game routes need the sync token and a known server", async () => {
		const body = { events: [], serverId: "teufort-01" };
		expect((await postJson("/api/renown/server-trace", body)).status).toBe(503);
		const stranger = await postJson(
			"/api/renown/server-trace",
			{ ...body, serverId: "someone-else" },
			GAME
		);
		expect(stranger.status).toBe(403);
	});

	test("only staff can search, and only by an id", async () => {
		setSession(MERC);
		expect((await request("/api/renown/admin/trace")).status).toBe(403);
		setSession(ADMIN);
		expect((await request("/api/renown/admin/trace?q=a%20b")).status).toBe(400);
		expect((await request("/api/renown/admin/trace?days=7")).status).toBe(200);
	});

	test("a report in a long match is found with what led to it", async () => {
		const at = Date.now() - 60 * 60_000;
		const event = (minute: number, more: Record<string, unknown>) => ({
			_id: `long-${minute}`,
			at: new Date(at + minute * 60_000),
			kind: "game",
			level: "info",
			matchId: "mvm_example-1765709999",
			source: "renown-plugin",
			...more,
		});
		await database.collection(TRACE_EVENTS).insertMany([
			event(-2, { event: "wave_start" }),
			event(-1, { event: "plugin_error", level: "error" }),
			event(0, {
				event: "game_report",
				kind: "report",
				reportId: "R-7KQ2M9XE",
			}),
			...Array.from({ length: 40 }, (_, index) =>
				event(index + 1, { event: "later" })
			),
		]);
		setSession(ADMIN);
		const seen = async (rest: string) => {
			const answer = await request(
				`/api/renown/admin/trace?q=R-7KQ2M9XE${rest}`
			);
			expect(answer.status).toBe(200);
			const { events } = (await answer.json()) as {
				events: { event: string }[];
			};
			return events.map((row) => row.event);
		};
		const all = ["later", "later", "game_report", "plugin_error", "wave_start"];
		expect(await seen("")).toEqual(all);
		expect(await seen("&limit=1")).toEqual(["game_report"]);
		// The filters choose what is shown, not what is found.
		expect(await seen("&level=error")).toEqual(["plugin_error"]);
		expect(await seen("&kind=report")).toEqual(["game_report"]);
	});

	test("a list of levels is filtered before the limit counts", async () => {
		const now = Date.now();
		await database.collection(TRACE_EVENTS).insertMany(
			(["info", "info", "warn", "info", "error"] as const).map(
				(level, index) => ({
					_id: `level-${index}`,
					at: new Date(now - index * 60_000),
					kind: "api",
					level,
					serverId: "upward-07",
					source: "renown-api",
				})
			)
		);
		setSession(ADMIN);
		const levels = async (level: string) => {
			const answer = await request(
				`/api/renown/admin/trace?serverId=upward-07&limit=2&level=${level}`
			);
			expect(answer.status).toBe(200);
			const { events } = (await answer.json()) as {
				events: { level: string }[];
			};
			return events.map((event) => event.level);
		};
		expect(await levels("warn,error")).toEqual(["warn", "error"]);
		expect(await levels("error")).toEqual(["error"]);
		expect(
			(await request("/api/renown/admin/trace?level=warn,broken")).status
		).toBe(400);
	});
});
