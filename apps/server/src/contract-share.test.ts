import { describe, expect, test } from "bun:test";

import {
	bestServerContracts,
	CONTRACT_SHARE_MAX,
	contractShare,
} from "./contract-share";

// Example data only: the contracts and counts below are made up.

const row = (
	contracts: { completed?: boolean; id: string; period?: number; progress: number }[]
) => ({ contracts });

describe("one contract count across game servers", () => {
	test("the best count in the newest period wins", () => {
		const best = bestServerContracts([
			row([
				{ id: "season-kill-feed", period: 1, progress: 40 },
				{ id: "daily-giants", period: 20800, progress: 5 },
			]),
			row([
				{ id: "season-kill-feed", period: 1, progress: 90 },
				{ completed: true, id: "daily-giants", period: 20799, progress: 12 },
			]),
		]);
		expect(best).toEqual(
			expect.arrayContaining([
				{ completed: false, id: "season-kill-feed", period: 1, progress: 90 },
				{ completed: false, id: "daily-giants", period: 20800, progress: 5 },
			])
		);
		expect(best).toHaveLength(2);
	});

	test("done on any server in the period is done", () => {
		const best = bestServerContracts([
			row([{ completed: true, id: "season-big-targets", period: 1, progress: 18 }]),
			row([{ id: "season-big-targets", period: 1, progress: 3 }]),
		]);
		expect(best).toEqual([
			{ completed: true, id: "season-big-targets", period: 1, progress: 18 },
		]);
	});

	test("malformed rows and entries are left out", () => {
		expect(
			bestServerContracts([
				null,
				{ contracts: "nope" },
				{ contracts: [{ id: 3, progress: 1 }, { id: "x" }, { id: "y", progress: -4 }] },
			])
		).toEqual([{ completed: false, id: "y", period: 0, progress: 0 }]);
	});

	test("a server gets the counts its merc's other servers are ahead on", () => {
		const share = contractShare(
			[
				{ id: "season-kill-feed", period: 1, progress: 10 },
				{ id: "season-big-targets", period: 1, progress: 9 },
				{ id: "daily-giants", period: 20800, progress: 0 },
				{ id: "class-mastery-spy-1", progress: 0 },
			],
			[
				row([
					{ id: "season-kill-feed", period: 1, progress: 40 },
					{ id: "season-big-targets", period: 1, progress: 4 },
					{ id: "daily-giants", period: 20799, progress: 7 },
					{ id: "class-mastery-spy-1", progress: 30 },
				]),
			]
		);
		expect(share).toEqual([
			{ id: "season-kill-feed", period: 1, progress: 40 },
			{ id: "class-mastery-spy-1", period: 0, progress: 30 },
		]);
	});

	test("one answer carries at most CONTRACT_SHARE_MAX counts", () => {
		const ids = Array.from({ length: CONTRACT_SHARE_MAX + 5 }, (_, i) => `c-${i}`);
		const share = contractShare(
			ids.map((id) => ({ id, period: 1, progress: 0 })),
			[row(ids.map((id) => ({ id, period: 1, progress: 2 })))]
		);
		expect(share).toHaveLength(CONTRACT_SHARE_MAX);
	});
});
