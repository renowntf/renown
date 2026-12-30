import { describe, expect, test } from "bun:test";

import { mapTotalsPipeline } from "./run-stats";

// The waves the map totals count as cleared: each mode reports its own way.

type Stage = Record<string, unknown>;

function stage(pipeline: Stage[], name: string): Stage[] {
	return pipeline.filter((entry) => name in entry);
}

/** The body of one stage (its `$group`, `$facet` and so on); fails the test when the stage is missing. */
function body(entry: Stage | undefined, name: string): Stage {
	const value = entry?.[name];
	if (typeof value !== "object" || value === null) {
		throw new Error(`no ${name} stage`);
	}
	return value as Stage;
}

/** How the totals work out the waves a run cleared. */
function wavesCleared() {
	const [, fields] = stage(mapTotalsPipeline(null), "$addFields");
	const { wavesCleared: cleared } = body(fields, "$addFields");
	return (
		cleared as {
			$switch: { branches: { case: Stage; then: unknown }[]; default: Stage };
		}
	).$switch;
}

describe("waves cleared", () => {
	test("a lost run cleared the waves before the one it fell on", () => {
		expect(wavesCleared().default).toEqual({
			$cond: [
				{ $eq: ["$completed", 1] },
				"$wave",
				{ $max: [0, { $subtract: ["$wave", 1] }] },
			],
		});
	});

	test("an endless run cleared every wave it reports", () => {
		expect(wavesCleared().branches[0]).toEqual({
			case: {
				$or: [
					{ $eq: ["$mode", "expedition"] },
					{ $eq: ["$playlistId", "gauntlet"] },
				],
			},
			then: "$wave",
		});
	});

	test("a Blitz run cleared the waves its mercs played, each once", () => {
		const pipeline = mapTotalsPipeline(null);
		const [group] = stage(pipeline, "$group");
		expect(body(group, "$group").blitzWaves).toEqual({
			$push: {
				$cond: [
					{ $eq: ["$playlistId", "blitz"] },
					{ $ifNull: ["$wavesCompleted", []] },
					[],
				],
			},
		});
		const [fields] = stage(pipeline, "$addFields");
		expect(body(fields, "$addFields").blitzWaves).toEqual({
			$reduce: {
				in: { $setUnion: ["$$value", "$$this"] },
				initialValue: [],
				input: "$blitzWaves",
			},
		});
		expect(wavesCleared().branches[1]).toEqual({
			case: { $gt: [{ $size: "$blitzWaves" }, 0] },
			then: { $size: "$blitzWaves" },
		});
	});
});
