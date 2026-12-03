import { describe, expect, test } from "bun:test";

import {
	countedMissionRatings,
	crowdRatingKey,
	findPlayedRun,
	isCrowdRatingValue,
	latestVotes,
	myMissionRating,
	type RunRatingAnswer,
	type SiteMissionVote,
} from "../src/index";

// Example data only: the mercs, runs and times below are made up.

const A = "76561198000031001";
const B = "76561198000031002";

function answer(fields: Partial<RunRatingAnswer>): RunRatingAnswer {
	return {
		map: "mvm_decoy",
		mission: "mvm_decoy_advanced",
		ratedAt: 1000,
		rating: "good",
		steamId: A,
		...fields,
	};
}

function vote(fields: Partial<SiteMissionVote>): SiteMissionVote {
	return {
		map: "mvm_decoy",
		mission: "mvm_decoy_advanced",
		ratedAt: 5000,
		rating: "very_good",
		steamId: A,
		...fields,
	};
}

function spread(rows: readonly { rating: string }[]) {
	const out: Record<string, number> = { bad: 0, good: 0, very_good: 0 };
	for (const row of rows) {
		out[row.rating] = (out[row.rating] ?? 0) + 1;
	}
	return out;
}

describe("counted mission ratings", () => {
	test("in-game answers alone all count", () => {
		const rows = countedMissionRatings(
			[answer({}), answer({ rating: "bad", steamId: B })],
			[]
		);
		expect(spread(rows)).toEqual({ bad: 1, good: 1, very_good: 0 });
	});

	test("a site vote replaces the merc's most recent in-game answer", () => {
		const rows = countedMissionRatings(
			[
				answer({ ratedAt: 1000, rating: "bad", runId: "r1" }),
				answer({ ratedAt: 2000, rating: "good", runId: "r2" }),
				answer({ rating: "good", steamId: B }),
			],
			[vote({ rating: "very_good" })]
		);
		// r2 (the latest) is replaced, r1 still counts, B is untouched.
		expect(rows).toHaveLength(3);
		expect(spread(rows)).toEqual({ bad: 1, good: 1, very_good: 1 });
	});

	test("a site vote with no in-game answer adds one rating", () => {
		const rows = countedMissionRatings([], [vote({ rating: "bad" })]);
		expect(rows).toEqual([
			{ map: "mvm_decoy", mission: "mvm_decoy_advanced", rating: "bad" },
		]);
	});

	test("one vote per merc and mission: the latest wins", () => {
		const rows = countedMissionRatings(
			[answer({})],
			[
				vote({ ratedAt: 5000, rating: "bad" }),
				vote({ ratedAt: 7000, rating: "very_good" }),
			]
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.rating).toBe("very_good");
	});

	test("a vote on another mission leaves this mission's answers alone", () => {
		const rows = countedMissionRatings(
			[answer({})],
			[vote({ mission: "mvm_decoy_intermediate" })]
		);
		expect(rows.map((row) => row.mission).sort()).toEqual([
			"mvm_decoy_advanced",
			"mvm_decoy_intermediate",
		]);
	});

	test("an answer with no mission counts for its map, and a vote there takes its map", () => {
		const rows = countedMissionRatings(
			[answer({ map: "mvm_coaltown", mission: "" })],
			[vote({ map: "", mission: "mvm_coaltown", rating: "bad" })]
		);
		expect(rows).toEqual([
			{ map: "mvm_coaltown", mission: "mvm_coaltown", rating: "bad" },
		]);
	});
});

describe("a merc's own rating", () => {
	const answers = [
		{ ratedAt: 1000, rating: "bad" as const, runId: "r1" },
		{ ratedAt: 3000, rating: "good" as const, runId: "r2" },
	];

	test("the site vote, else the latest in-game answer", () => {
		expect(myMissionRating(answers, null)).toEqual({
			from: "game",
			rating: "good",
		});
		expect(
			myMissionRating(answers, { ratedAt: 2000, rating: "very_good" })
		).toEqual({
			from: "site",
			rating: "very_good",
		});
		expect(myMissionRating([], null)).toEqual({ from: null, rating: null });
	});

	test("on a run's end screen, that run's answer when it is newer than the vote", () => {
		expect(
			myMissionRating(answers, { ratedAt: 2000, rating: "very_good" }, "r2")
		).toEqual({ from: "game", rating: "good" });
		expect(
			myMissionRating(answers, { ratedAt: 4000, rating: "very_good" }, "r2")
		).toEqual({ from: "site", rating: "very_good" });
		expect(myMissionRating(answers, null, "r9")).toEqual({
			from: "game",
			rating: "good",
		});
	});
});

describe("map votes and keys", () => {
	test("one map vote per merc: the latest wins", () => {
		const votes = latestVotes([
			{ rating: "bad", ratedAt: 1, steamId: A, target: "mvm_decoy" },
			{ rating: "good", ratedAt: 2, steamId: A, target: "mvm_decoy" },
			{ rating: "bad", ratedAt: 1, steamId: B, target: "mvm_decoy" },
			{ rating: "good", ratedAt: 1, steamId: A, target: "mvm_rottenburg" },
		]);
		expect(votes).toHaveLength(3);
		expect(
			votes.find((v) => v.steamId === A && v.target === "mvm_decoy")?.rating
		).toBe("good");
	});

	test("keys are written the way the game writes them", () => {
		expect(crowdRatingKey("MvM_Decoy_Advanced")).toBe("mvm_decoy_advanced");
		expect(crowdRatingKey("aot route.1")).toBe("aot-route-1");
		expect(crowdRatingKey("mvm-ghost town", "maps")).toBe("mvm_ghost_town");
		expect(isCrowdRatingValue("very_good")).toBe(true);
		expect(isCrowdRatingValue("meh")).toBe(false);
	});

	test("played: a mission by its run, a map by any mission on it", () => {
		const runs = [
			{ map: "mvm_decoy", missionId: "mvm_decoy_advanced" },
			{ map: "mvm_coaltown", missionId: "" },
		];
		expect(findPlayedRun(runs, "missions", "mvm_decoy_advanced")).toEqual(
			runs[0] ?? null
		);
		expect(findPlayedRun(runs, "missions", "mvm_decoy_expert")).toBeNull();
		expect(findPlayedRun(runs, "maps", "mvm_decoy")?.missionId).toBe(
			"mvm_decoy_advanced"
		);
		expect(findPlayedRun(runs, "missions", "mvm_coaltown")?.map).toBe(
			"mvm_coaltown"
		);
		expect(findPlayedRun(runs, "maps", "mvm_mannworks")).toBeNull();
	});
});
