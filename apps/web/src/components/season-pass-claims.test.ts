import { describe, expect, test } from "bun:test";

import { claimInTurn } from "./season-pass-claims";
import { parseSeasonPassState, type SeasonPassState } from "./season-pass-view";

const FULL = "Your pocket for Contract Rerolls is full.";

/** Claims `ids` from a pass that answers `refusals` for some of them. */
async function claimAll(
	ids: readonly string[],
	refusals: Readonly<Record<string, () => Response>>,
	now: SeasonPassState | null = null
) {
	const claimed: string[] = [];
	const sent: string[] = [];
	const states: SeasonPassState[] = [];
	let reads = 0;
	const round = await claimInTurn(
		ids,
		(rewardId) => {
			sent.push(rewardId);
			const refusal = refusals[rewardId];
			if (refusal) {
				return Promise.resolve(refusal());
			}
			claimed.push(rewardId);
			return Promise.resolve(
				Response.json({ claimed, level: 40, seasonId: "season-1", xp: 0 })
			);
		},
		(state) => states.push(state),
		() => {
			reads += 1;
			return Promise.resolve(now);
		}
	);
	return { last: states.at(-1), reads, round, sent };
}

describe("a round of season pass claims", () => {
	test("goes on past a refused reward and says which one stays", async () => {
		const { last, reads, round, sent } = await claimAll(
			["hat", "reroll", "bars"],
			{ reroll: () => Response.json({ error: FULL }, { status: 409 }) }
		);
		expect(reads).toBe(0);
		expect(sent).toEqual(["hat", "reroll", "bars"]);
		expect(round).toEqual({
			done: 2,
			kept: [{ reason: FULL, rewardId: "reroll" }],
			steam: null,
		});
		expect(last?.claimed).toEqual(["hat", "bars"]);
	});

	test("ends when the pass is not there", async () => {
		const { round, sent } = await claimAll(["hat", "bars", "title"], {
			bars: () => Response.json({ error: "Not available" }, { status: 503 }),
		});
		expect(sent).toEqual(["hat", "bars"]);
		expect(round).toEqual({ done: 1, kept: [], steam: null });
	});

	test("a season that is over shows the pass of the new one", async () => {
		const next = parseSeasonPassState({
			claimed: [],
			level: 1,
			seasonId: "season-2",
			xp: 0,
		});
		const { last, reads, round, sent } = await claimAll(
			["hat", "bars"],
			{
				hat: () =>
					Response.json(
						{ error: "No such reward this season" },
						{ status: 400 }
					),
			},
			next
		);
		expect(sent).toEqual(["hat"]);
		expect(reads).toBe(1);
		expect(last?.seasonId).toBe("season-2");
		expect(round).toEqual({ done: 0, kept: [], steam: null });
	});

	test("ends when the account needs Steam", async () => {
		const { round, sent } = await claimAll(["hat", "bars"], {
			hat: () =>
				Response.json(
					{ code: "STEAM_REQUIRED", error: "Link", feature: "season-pass" },
					{ status: 409 }
				),
		});
		expect(sent).toEqual(["hat"]);
		expect(round).toEqual({ done: 0, kept: [], steam: "season-pass" });
	});
});

describe("a claim without an answer", () => {
	const pass = (claimed: string[]) =>
		parseSeasonPassState({ claimed, level: 40, seasonId: "season-1", xp: 0 });
	const lost = () => {
		throw new DOMException("Too long", "TimeoutError");
	};

	test("counts when the pass says it went through, and is sent once", async () => {
		const { last, reads, round, sent } = await claimAll(
			["hat", "bars"],
			{ hat: lost },
			pass(["hat"])
		);
		expect(sent).toEqual(["hat"]);
		expect(reads).toBe(1);
		expect(last?.claimed).toEqual(["hat"]);
		expect(round).toEqual({ done: 1, kept: [], steam: null });
	});

	test("does not count when the pass still offers it", async () => {
		const { round } = await claimAll(["hat"], { hat: lost }, pass([]));
		expect(round).toEqual({ done: 0, kept: [], steam: null });
	});

	test("ends the round when the pass does not answer either", async () => {
		const round = await claimInTurn(
			["hat", "bars"],
			() => Promise.reject(new TypeError("Failed to fetch")),
			() => undefined,
			() => Promise.reject(new TypeError("Failed to fetch"))
		);
		expect(round).toEqual({ done: 0, kept: [], steam: null });
	});
});
