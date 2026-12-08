import { describe, expect, test } from "bun:test";

import {
	canWantMore,
	handoverText,
	missionSuggestions,
	PARTY_MAX_WANTS,
	parseHandover,
	type PartyHandover,
	type PartyMember,
	wantCount,
} from "../src/index";

// Example data only: the mercs and missions below are made up.

function member(
	steamId: string,
	wants: readonly string[],
	leader = false
): PartyMember {
	return {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: `Example ${steamId}`,
		image: null,
		leader,
		steamId,
		wants,
		you: false,
	};
}

describe("mission suggestions", () => {
	test("counts each member once, most wanted first, then first asked", () => {
		const suggestions = missionSuggestions([
			member("lead", ["missions:c"], true),
			member("a", ["missions:b", "missions:a"]),
			member("b", ["missions:a", "missions:a"]),
			member("c", ["missions:c", "missions:a"]),
		]);
		expect(
			suggestions.map((entry) => [
				entry.entryId,
				entry.by.map((by) => by.steamId),
			])
		).toEqual([
			["missions:a", ["a", "b", "c"]],
			["missions:b", ["a"]],
			["missions:c", ["c"]],
		]);
	});

	test("an API older than suggestions shows none", () => {
		const old = { ...member("a", []), wants: undefined };
		expect(missionSuggestions([old])).toEqual([]);
		expect(canWantMore(old)).toBe(true);
	});

	test("says the count and caps a member's suggestions", () => {
		expect(wantCount(1)).toBe("1 wants");
		expect(wantCount(3)).toBe("3 want");
		const full = Array.from({ length: PARTY_MAX_WANTS }, (_, i) => `m:${i}`);
		expect(canWantMore(member("a", full))).toBe(false);
		expect(canWantMore(member("a", full.slice(1)))).toBe(true);
	});
});

describe("the handover notice", () => {
	const handover = (reason: PartyHandover["reason"]): PartyHandover => ({
		at: "2026-12-01T04:05:00.000Z",
		from: { displayName: "Example Heavy", steamId: "old" },
		reason,
		to: { displayName: "Example Medic", steamId: "new" },
	});

	test("an away leader, as the new leader, the old one and the rest read it", () => {
		expect(handoverText(handover("away"), "new")).toEqual({
			body: "Example Heavy was away for 5 minutes. You pick the missions and start the queue now.",
			title: "You lead the party now",
		});
		expect(handoverText(handover("away"), "old")).toEqual({
			body: "Example Medic leads the party now. You were away for 5 minutes.",
			title: "New party leader",
		});
		expect(handoverText(handover("away"), "other").body).toBe(
			"Example Medic leads the party now. Example Heavy was away for 5 minutes."
		);
	});

	test("reads a handover from the API and nothing else", () => {
		expect(parseHandover(handover("left"))).toEqual(handover("left"));
		expect(
			parseHandover({
				...handover("away"),
				from: { steamId: "old" },
			})?.from
		).toEqual({ displayName: "Mercenary", steamId: "old" });
		expect(parseHandover({ ...handover("away"), reason: "vote" })).toBeNull();
		expect(parseHandover({ ...handover("away"), to: null })).toBeNull();
		expect(parseHandover(null)).toBeNull();
	});

	test("a leader who left, and a promotion", () => {
		expect(handoverText(handover("left"), "other").body).toBe(
			"Example Medic leads the party now. Example Heavy left the party."
		);
		expect(handoverText(handover("promoted"), "new").body).toBe(
			"Example Heavy made you the party leader."
		);
		expect(handoverText(handover("promoted"), "old").body).toBe(
			"You made Example Medic the party leader."
		);
		expect(handoverText(handover("promoted"), "other").body).toBe(
			"Example Heavy made Example Medic the party leader."
		);
	});
});
