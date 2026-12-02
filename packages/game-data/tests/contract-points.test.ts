import { describe, expect, test } from "bun:test";

import {
	CONTRACT_OBJECTIVES_MAX,
	CONTRACT_POINTS_MAX,
	type ContractDefinition,
	campaignContract,
	contractObjectives,
	contractPointsEarned,
	contractPointsProblem,
	isContractObjective,
	normalizeAdminContract,
} from "../src/index";

// Example data only: the contracts below are made up. The campaign one
// follows the shape of a TF2 Jungle Inferno contract (100 CP, a primary
// objective and two bonus objectives), not its real numbers.

const NO_REWARD = { badge: "", bonusXp: 0, cosmetic: "", title: "" };

function contract(
	id: string,
	extra: Partial<ContractDefinition> = {}
): ContractDefinition {
	return {
		cadence: "weekly",
		description: `${id} description`,
		event: "player_death",
		filters: {},
		goal: 100,
		id,
		mapId: "any",
		mode: "rift",
		progress: 0,
		reward: { ...NO_REWARD },
		statKey: "robotsKilled",
		title: id,
		...extra,
	};
}

function objective(
	id: string,
	parent: string,
	extra: Partial<ContractDefinition> = {}
): ContractDefinition {
	return contract(id, { goal: 3, parent, points: 10, ...extra });
}

describe("isContractObjective", () => {
	test("is true only for a row with a parent", () => {
		expect(isContractObjective(contract("a"))).toBe(false);
		expect(isContractObjective(contract("a", { parent: "" }))).toBe(false);
		expect(isContractObjective(objective("b", "a"))).toBe(true);
	});
});

describe("contractObjectives", () => {
	test("returns one contract's objectives in list order", () => {
		const list = [
			objective("a-2", "a"),
			contract("a"),
			objective("b-1", "b"),
			contract("b"),
			objective("a-1", "a"),
		];
		expect(contractObjectives(list, "a").map((row) => row.id)).toEqual([
			"a-2",
			"a-1",
		]);
		expect(contractObjectives(list, "c")).toEqual([]);
	});
});

describe("contractPointsProblem", () => {
	test("accepts a list without points or parents", () => {
		expect(contractPointsProblem([contract("a"), contract("b")])).toBe(
			undefined
		);
		expect(contractPointsProblem([])).toBe(undefined);
	});

	test("accepts a contract with objectives, in any order", () => {
		expect(
			contractPointsProblem([
				objective("a-1", "a"),
				contract("a", { points: 2 }),
				objective("a-2", "a", { points: CONTRACT_POINTS_MAX }),
			])
		).toBe(undefined);
	});

	test("refuses points outside 1 to the maximum or not whole", () => {
		for (const points of [0, -1, 1.5, CONTRACT_POINTS_MAX + 1, Number.NaN]) {
			expect(contractPointsProblem([contract("a", { points })])).toBe(
				"Contract a points must be a whole number from 1 to 1000"
			);
		}
		expect(contractPointsProblem([contract("a", { points: 1 })])).toBe(
			undefined
		);
	});

	test("refuses an unknown parent", () => {
		expect(contractPointsProblem([objective("a-1", "a")])).toBe(
			"Contract a-1 names an unknown parent a"
		);
	});

	test("refuses a contract that is its own parent", () => {
		expect(contractPointsProblem([objective("a", "a")])).toBe(
			"Contract a cannot be its own parent"
		);
	});

	test("refuses a parent that is an objective itself", () => {
		expect(
			contractPointsProblem([
				contract("a"),
				objective("a-1", "a"),
				objective("a-1-1", "a-1"),
			])
		).toBe("Contract a-1-1 has a parent that is an objective itself");
	});

	test("refuses an objective whose cadence or mode differs", () => {
		const message = "Contract a-1 must have the cadence and mode of its parent";
		expect(
			contractPointsProblem([
				contract("a"),
				objective("a-1", "a", { cadence: "daily" }),
			])
		).toBe(message);
		expect(
			contractPointsProblem([
				contract("a"),
				objective("a-1", "a", { mode: "expedition" }),
			])
		).toBe(message);
	});

	test("refuses more objectives than the maximum", () => {
		const rows = [contract("a")];
		for (let index = 1; index <= CONTRACT_OBJECTIVES_MAX; index += 1) {
			rows.push(objective(`a-${index}`, "a"));
		}
		expect(contractPointsProblem(rows)).toBe(undefined);
		rows.push(objective("a-extra", "a"));
		expect(contractPointsProblem(rows)).toBe(
			"Contract a has more than 3 bonus objectives"
		);
	});

	test("refuses an objective with a reward of its own", () => {
		const message = "Contract a-1 is an objective and pays no reward";
		for (const reward of [
			{ ...NO_REWARD, badge: "badge" },
			{ ...NO_REWARD, title: "title" },
			{ ...NO_REWARD, cosmetic: "banner" },
			{ ...NO_REWARD, bonusXp: 50 },
		]) {
			expect(
				contractPointsProblem([
					contract("a"),
					objective("a-1", "a", { reward }),
				])
			).toBe(message);
		}
		expect(
			contractPointsProblem([
				contract("a", { reward: { ...NO_REWARD, bonusXp: 500 } }),
				objective("a-1", "a"),
			])
		).toBe(undefined);
	});

	test("names the first problem in list order", () => {
		expect(
			contractPointsProblem([
				contract("a", { points: 0 }),
				objective("b-1", "b"),
			])
		).toBe("Contract a points must be a whole number from 1 to 1000");
	});
});

describe("normalizeAdminContract", () => {
	test("carries parent and points, and adds neither when unset", () => {
		const row = normalizeAdminContract({
			cadence: "weekly",
			id: "a-1",
			parent: "a",
			points: 10,
		});
		expect(row.parent).toBe("a");
		expect(row.points).toBe(10);
		const plain = normalizeAdminContract({ id: "a" });
		expect("parent" in plain).toBe(false);
		expect("points" in plain).toBe(false);
	});
});

describe("campaignContract", () => {
	const base = contract("robot-wrangler", {
		actorField: "player",
		actorType: "userid",
		description: "Earn 100 CP. Destroy robots for 2 CP each.",
		event: "player_death",
		filters: { robot: "1" },
		goal: 100,
		mapId: "mvm_rottenburg",
		mission: "mvm_rottenburg_advanced1",
		points: 2,
		reward: { ...NO_REWARD, bonusXp: 500 },
		title: "Robot Wrangler",
	});

	test("builds the contract and its bonus objectives as rows", () => {
		const rows = campaignContract({
			contract: base,
			objectives: [
				{
					description: "Destroy a giant robot.",
					event: "player_death",
					filters: { giant: "1" },
					id: "robot-wrangler-giant",
					points: 10,
					times: 3,
					title: "Giant slayer",
				},
				{
					amountField: "streak",
					description: "Get 5 kills in a single life.",
					event: "renown_kill_streak",
					id: "robot-wrangler-streak",
					points: 20,
					times: 1,
					title: "On a roll",
				},
			],
		});
		expect(rows).toHaveLength(3);
		expect(rows[0]).toEqual(base);
		expect(rows[0]).not.toBe(base);
		expect(rows[1]).toEqual({
			actorField: "player",
			actorType: "userid",
			amountField: "",
			cadence: "weekly",
			description: "Destroy a giant robot.",
			event: "player_death",
			filters: { giant: "1" },
			goal: 3,
			id: "robot-wrangler-giant",
			mapId: "mvm_rottenburg",
			mission: "mvm_rottenburg_advanced1",
			mode: "rift",
			parent: "robot-wrangler",
			points: 10,
			progress: 0,
			reward: NO_REWARD,
			statKey: "robotsKilled",
			title: "Giant slayer",
		});
		expect(rows[2]).toMatchObject({
			amountField: "streak",
			filters: {},
			goal: 1,
			parent: "robot-wrangler",
			points: 20,
		});
		expect(contractPointsProblem(rows)).toBe(undefined);
		expect(contractObjectives(rows, "robot-wrangler")).toHaveLength(2);
	});

	test("leaves out optional fields the contract does not set", () => {
		const [, row] = campaignContract({
			contract: contract("plain"),
			objectives: [
				{
					description: "Do it.",
					event: "player_death",
					id: "plain-1",
					points: 5,
					times: 2,
					title: "Do it",
				},
			],
		});
		expect(row && "mission" in row).toBe(false);
		expect(row && "actorField" in row).toBe(false);
		expect(row && "actorType" in row).toBe(false);
	});

	test("throws on rows the rules refuse", () => {
		const one = {
			description: "Do it.",
			event: "player_death",
			id: "x",
			points: 5,
			times: 2,
			title: "Do it",
		};
		expect(() =>
			campaignContract({
				contract: base,
				objectives: [{ ...one, points: 0 }],
			})
		).toThrow("Contract x points must be a whole number from 1 to 1000");
		expect(() =>
			campaignContract({
				contract: base,
				objectives: [1, 2, 3, 4].map((index) => ({ ...one, id: `x-${index}` })),
			})
		).toThrow("Contract robot-wrangler has more than 3 bonus objectives");
		expect(() =>
			campaignContract({
				contract: { ...base, parent: "other" },
				objectives: [],
			})
		).toThrow("Contract robot-wrangler names an unknown parent other");
		expect(() =>
			campaignContract({
				contract: base,
				objectives: [{ ...one, id: "robot-wrangler" }],
			})
		).toThrow("Contract robot-wrangler cannot be its own parent");
	});
});

describe("contractPointsEarned", () => {
	test("splits the total into primary and bonus points", () => {
		expect(
			contractPointsEarned({ progress: 64 }, [
				{ points: 10, progress: 2 },
				{ points: 20, progress: 1 },
			])
		).toEqual({ bonus: 40, primary: 24, total: 64 });
	});

	test("counts an objective without points as 1 each", () => {
		expect(contractPointsEarned({ progress: 5 }, [{ progress: 3 }])).toEqual({
			bonus: 3,
			primary: 2,
			total: 5,
		});
	});

	test("floors primary at 0 and works without objectives", () => {
		expect(
			contractPointsEarned({ progress: 10 }, [{ points: 10, progress: 3 }])
		).toEqual({ bonus: 30, primary: 0, total: 10 });
		expect(contractPointsEarned({ progress: 7 }, [])).toEqual({
			bonus: 0,
			primary: 7,
			total: 7,
		});
	});
});
