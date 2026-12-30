import { describe, expect, test } from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	MAPS,
	MVM_MISSIONS,
	type RenownAdminConfig,
	WORKSHOP_MAPS,
	withAdminWorkshopMap,
} from "@renown/game-data";

import {
	changeCount,
	changesLine,
	editorProblem,
	editorText,
	entryCount,
	jsonProblem,
	laterDrafts,
	savedPayload,
	seasonChanges,
	withDrafts,
	withLaterEdits,
} from "./season-changes";

const saved: RenownAdminConfig = DEFAULT_ADMIN_CONFIG;

const toggled = (values: readonly string[], id: string) =>
	values.includes(id)
		? values.filter((value) => value !== id)
		: [...values, id];

describe("What a save sends and keeps", () => {
	const version = "2026-12-20T10:00:00.000Z";
	const read = {
		...saved,
		tunables: { dailyDuty: { punchXp: 250 } },
		version,
	};
	const players = (maxPlayers: number) => ({
		operation: { ...saved.operation, maxPlayers },
	});

	test("the version it read, and no tunables it did not change", () => {
		const sent = savedPayload(read, { ...read, ...players(8) });
		expect(sent.version).toBe(version);
		expect(sent.operation.maxPlayers).toBe(8);
		expect(sent).not.toHaveProperty("tunables");
		const tuned = { dailyDuty: { punchXp: 300 } };
		expect(savedPayload(read, { ...read, tunables: tuned }).tunables).toEqual(
			tuned
		);
	});

	test("edits made while the save ran stay, the rest is as answered", () => {
		const sent = { ...read, ...players(8) };
		const season = { ...saved.season, label: "Edited later" };
		const answer = { ...sent, version: "2026-12-20T10:00:01.000Z" };
		const after = withLaterEdits(sent, { ...sent, season }, answer);
		expect(after.season.label).toBe("Edited later");
		expect(after.operation.maxPlayers).toBe(8);
		expect(after.version).toBe(answer.version);
		expect(seasonChanges(answer, after, {})).toMatchObject({
			playlists: 0,
			season: 1,
		});
	});

	test("an editor's text written while the save ran stays", () => {
		expect(
			laterDrafts(
				{ contracts: "[]", seasonContracts: "[]" },
				{ contracts: "[]", mapContracts: "{}", seasonContracts: "[1]" }
			)
		).toEqual({ mapContracts: "{}", seasonContracts: "[1]" });
	});
});

describe("What changed in the season", () => {
	test("nothing edited is no change, and a change set back is none", () => {
		expect(changeCount(seasonChanges(saved, saved, {}))).toBe(0);
		const id = MAPS[0]?.id as string;
		const once = { ...saved, enabledMapIds: toggled(saved.enabledMapIds, id) };
		const twice = { ...once, enabledMapIds: toggled(once.enabledMapIds, id) };
		expect(seasonChanges(saved, once, {}).maps).toBe(1);
		// Back in the list, at another place in it.
		expect(changeCount(seasonChanges(saved, twice, {}))).toBe(0);
	});

	test("each page counts its own", () => {
		const edited: RenownAdminConfig = {
			...saved,
			enabledMissionIds: toggled(
				saved.enabledMissionIds,
				MVM_MISSIONS[0]?.popfile as string
			),
			operation: { ...saved.operation, dailyExpeditionCount: 99 },
			season: { ...saved.season, startDate: "2031-01-01" },
		};
		const changes = seasonChanges(saved, edited, {
			contracts: "[]",
			mapContracts: editorText(saved, "mapContracts"),
		});
		expect(changes).toEqual({
			contracts: 1,
			maps: 0,
			missions: 1,
			playlists: 1,
			season: 1,
		});
		expect(changeCount(changes)).toBe(4);
	});

	test("a Workshop map is one change, its missions with it", () => {
		const id = WORKSHOP_MAPS[0]?.id as string;
		const off = withAdminWorkshopMap(saved, id, false);
		const on = withAdminWorkshopMap(off, id, true);
		const changes = seasonChanges(off, on, {});
		expect(changes.maps).toBe(1);
		expect(changes.missions).toBe(0);
	});

	test("the bar says how many", () => {
		expect(changesLine(1)).toBe("1 change not saved");
		expect(changesLine(3)).toBe("3 changes not saved");
	});
});

describe("The contract editors", () => {
	test("a text that does not read names a line and keeps the save back", () => {
		expect(jsonProblem('{\n  "a": 1\n}')).toBeNull();
		expect(jsonProblem('{\n  "a": 1,\n  oops\n}')).toMatch(
			/^Line \d+ does not parse\.$/
		);
		expect(withDrafts(saved, { seasonContracts: "[" })).toEqual({
			problem: "Season contracts: Line 1 does not parse. Nothing was saved.",
		});
	});

	test("the texts that read go into what is saved", () => {
		const seasonContracts = saved.seasonContracts.slice(0, 1);
		const answer = withDrafts(saved, {
			seasonContracts: JSON.stringify(seasonContracts),
		});
		expect("config" in answer && answer.config.seasonContracts).toEqual(
			seasonContracts
		);
		expect("config" in answer && answer.config.contracts).toEqual(
			saved.contracts
		);
	});

	test("an empty list keeps the save back, by its name", () => {
		expect(editorProblem("seasonContracts", "[]")).toStartWith(
			"Season contracts: the list is empty."
		);
		expect(editorProblem("seasonContracts", "[")).toBe(
			"Line 1 does not parse."
		);
		// No event is running, and no map has a contract: both are fine.
		expect(editorProblem("featuredEvent", "null")).toBeNull();
		expect(editorProblem("mapContracts", "{}")).toBeNull();
		for (const [config, drafts, name] of [
			[saved, { seasonContracts: "[]" }, "Season contracts"],
			[{ ...saved, enabledMapIds: [] }, {}, "Maps in rotation"],
			[{ ...saved, enabledAotRouteIds: [] }, {}, "AOT routes"],
		] as const) {
			const answer = withDrafts(config, drafts);
			const problem = "problem" in answer ? answer.problem : "";
			expect(problem).toStartWith(`${name}: the list is empty.`);
			expect(problem).toEndWith("Nothing was saved.");
		}
	});

	test("the closed line counts the entries", () => {
		expect(entryCount("[1,2,3]")).toBe(3);
		expect(entryCount('{"a":1,"b":2}')).toBe(2);
		expect(entryCount("null")).toBeNull();
		expect(entryCount("[")).toBeNull();
	});
});
