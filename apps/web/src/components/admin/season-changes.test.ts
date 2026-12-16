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
	editorText,
	entryCount,
	jsonProblem,
	seasonChanges,
	withDrafts,
} from "./season-changes";

const saved: RenownAdminConfig = DEFAULT_ADMIN_CONFIG;

const toggled = (values: readonly string[], id: string) =>
	values.includes(id)
		? values.filter((value) => value !== id)
		: [...values, id];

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
		const answer = withDrafts(saved, { seasonContracts: "[]" });
		expect("config" in answer && answer.config.seasonContracts).toEqual([]);
		expect("config" in answer && answer.config.contracts).toEqual(
			saved.contracts
		);
	});

	test("the closed line counts the entries", () => {
		expect(entryCount("[1,2,3]")).toBe(3);
		expect(entryCount('{"a":1,"b":2}')).toBe(2);
		expect(entryCount("null")).toBeNull();
		expect(entryCount("[")).toBeNull();
	});
});
