import { beforeEach, describe, expect, test } from "bun:test";
import { DEFAULT_ADMIN_CONFIG, parseAdminOverview } from "@renown/game-data";

import {
	database,
	downCollections,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	useRenownRoutes,
} from "./renown-routes-harness";

// What the settings page reads and saves: the stored config or a refusal,
// never the defaults in its place, and a save only over the version it read.

const CONFIG = "/api/renown/admin/config";
const { operation } = DEFAULT_ADMIN_CONFIG;
const withPlayers = (maxPlayers: number) => ({
	operation: { ...operation, maxPlayers },
});

interface Answer {
	error?: string;
	operation?: { maxPlayers: number };
	version?: string | null;
}

async function read(): Promise<Answer & { status: number }> {
	const response = await request(CONFIG);
	return { ...((await response.json()) as Answer), status: response.status };
}

async function save(body: object): Promise<Answer & { status: number }> {
	const response = await postJson(CONFIG, body);
	return { ...((await response.json()) as Answer), status: response.status };
}

const stored = () => database.documents("renown_game_config")[0];

useRenownRoutes();

beforeEach(() => {
	resetRouteInvariants();
	setSession({
		user: { id: "admin-1", name: "Example Admin", role: "admin" },
	});
});

describe("Admin config: the read", () => {
	test("none stored answers the defaults, with no version", async () => {
		expect(await read()).toMatchObject({
			operation,
			status: 200,
			version: null,
		});
	});

	test("a config that cannot be read is refused, not shown as the defaults", async () => {
		database.seed("renown_game_config", [
			{ _id: "current", ...withPlayers(8), updatedAt: new Date() },
		]);
		downCollections.add("renown_game_config");
		const answer = await read();
		expect(answer.status).toBe(503);
		expect(answer.error).toContain("could not be read");
		expect(answer).not.toHaveProperty("operation");
	});

	test("a stored config that does not pass its check is refused too", async () => {
		database.seed("renown_game_config", [
			{ _id: "current", operation: "broken", updatedAt: new Date() },
		]);
		expect((await read()).status).toBe(503);
		// The public site still renders, from the defaults.
		expect((await request("/api/renown/bootstrap")).status).toBe(200);
	});
});

describe("Admin config: a save that is refused says why", () => {
	const refused = async (body: object) => {
		const answer = await save({ ...body, version: null });
		expect(answer.status).toBe(400);
		expect(stored()).toBeUndefined();
		return answer.error;
	};
	const rules = (over: object) => ({ operation: { ...operation, ...over } });

	test("the rule it breaks", async () => {
		expect(await refused(rules({ maxPlayers: 2, minPlayers: 4 }))).toBe(
			"Minimum mercs cannot be more than Maximum mercs"
		);
		const [route] = DEFAULT_ADMIN_CONFIG.enabledAotRouteIds;
		expect(await refused({ enabledAotRouteIds: [route] })).toBe(
			"Tick at least as many AOT routes as there are Weekly Missions"
		);
	});

	test("the field that is not right, as the page calls it", async () => {
		// An emptied number field is sent as 0.
		expect(await refused(rules({ weeklyMissionCount: 0 }))).toBe(
			"Weekly Missions is not right. Use 1 or more."
		);
		expect(await refused(rules({ weeklyMissionCount: 9 }))).toBe(
			"Weekly Missions is not right. Use 5 or less."
		);
		expect(await refused(rules({ dailyExpeditionCount: 1.5 }))).toBe(
			"Daily Expeditions is not right. Use a whole number."
		);
		expect(await refused({ enabledMapIds: "none" })).toBe(
			"enabledMapIds is not right."
		);
		expect(await refused(rules({ luck: 1 }))).toBe(
			"Unknown setting operation.luck"
		);
	});

	test("a list that is empty, which would read as the built-in one", async () => {
		const lists = {
			contracts: "Mission contracts",
			enabledAotRouteIds: "AOT routes",
			enabledMapIds: "Maps in rotation",
			enabledMissionIds: "Missions",
			masteryContracts: "Mastery contracts",
			seasonContracts: "Season contracts",
			seasonPassRewards: "Season pass rewards",
		};
		for (const [key, name] of Object.entries(lists)) {
			expect(await refused({ [key]: [] })).toStartWith(
				`${name}: the list is empty.`
			);
		}
	});

	test("one stored empty before never holds back the rest", async () => {
		database.seed("renown_game_config", [
			{
				_id: "current",
				...withPlayers(8),
				enabledMapIds: [],
				seasonContracts: [],
				updatedAt: new Date(),
			},
		]);
		const config = await read();
		expect(config.status).toBe(200);
		// The page sends back what it read, with its own change.
		const { status: _status, ...sent } = { ...config, ...withPlayers(7) };
		const answer = await save(sent);
		expect(answer.status).toBe(202);
		expect(stored()).toMatchObject(withPlayers(7));
		// The built-in maps, next to the season's own.
		const { enabledMapIds } = stored() as { enabledMapIds: string[] };
		expect(enabledMapIds).toEqual(
			expect.arrayContaining([...DEFAULT_ADMIN_CONFIG.enabledMapIds])
		);
	});
});

describe("Admin config: the save", () => {
	test("two saves from one version: the first stays, the second is refused", async () => {
		const { version } = await read();
		const first = await save({ ...withPlayers(8), version });
		expect(first.status).toBe(202);
		const second = await save({ ...withPlayers(7), version });
		expect(second.status).toBe(409);
		expect(second.error).toContain("changed since");
		expect(stored()).toMatchObject(withPlayers(8));

		// Again with a version that is a time, not "none stored".
		const next = await save({ ...withPlayers(6), version: first.version });
		expect(next.status).toBe(202);
		const late = await save({ ...withPlayers(5), version: first.version });
		expect(late.status).toBe(409);
		expect(stored()).toMatchObject(withPlayers(6));
		expect(database.documents("renown_game_config")).toHaveLength(1);
	});

	test("two saves at the same moment: one of them wins", async () => {
		const first = await save({ ...withPlayers(8), version: null });
		const { version } = first;
		const answers = await Promise.all([
			save({ ...withPlayers(7), version }),
			save({ ...withPlayers(6), version }),
		]);
		expect(answers.map(({ status }) => status).sort()).toEqual([202, 409]);
	});

	test("a page that sends no version is refused", async () => {
		const answer = await save(withPlayers(8));
		expect(answer.status).toBe(409);
		expect(answer.error).toContain("Reload the page");
		expect(stored()).toBeUndefined();
	});

	test("a stored config without a time saves once", async () => {
		database.seed("renown_game_config", [
			{ _id: "current", ...withPlayers(8) },
		]);
		expect((await read()).version).toBeNull();
		expect((await save({ ...withPlayers(7), version: null })).status).toBe(202);
		expect((await save({ ...withPlayers(6), version: null })).status).toBe(409);
		expect(stored()).toMatchObject(withPlayers(7));
	});

	test("tunables that are left out stay as they are", async () => {
		const tuned = await postJson("/api/renown/admin/tunables", {
			tunables: { dailyDuty: { punchXp: 250 } },
		});
		expect(tuned.status).toBe(202);
		const { version } = await read();
		expect((await save({ ...withPlayers(8), version })).status).toBe(202);
		expect(stored()).toMatchObject({
			tunables: { dailyDuty: { punchXp: 250 } },
		});
	});

	test("the staff log says who saved it and when", async () => {
		const { version } = await save({ ...withPlayers(8), version: null });
		await save({ ...withPlayers(7), version: null });
		const overview = parseAdminOverview(
			await (await request("/api/renown/admin/overview")).json()
		);
		expect(overview?.desk).toMatchObject([
			{ at: version, by: "Example Admin", label: "Saved the season settings" },
		]);
		expect(overview?.actions).toHaveLength(1);
	});

	test("a save stands when the staff log cannot be written", async () => {
		downCollections.add("renown_config_log");
		const answer = await save({ ...withPlayers(8), version: null });
		expect(answer.status).toBe(202);
		expect(stored()).toMatchObject(withPlayers(8));
	});
});
