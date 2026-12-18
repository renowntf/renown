import { describe, expect, test } from "bun:test";

import {
	checkGauntletPopfile,
	encodeGauntletSeed,
	formatGauntletSeed,
	GAUNTLET_BOSS_EVERY,
	GAUNTLET_MAX_MERCS,
	GAUNTLET_PROCGEN_WAVES,
	GAUNTLET_ROBOT_LIMIT,
	GAUNTLET_ROBOTS,
	type GauntletTier,
	gauntletCommonCap,
	gauntletGiantCap,
	gauntletIcon,
	gauntletMapRoutes,
	gauntletMinCurrency,
	gauntletPopfileHeader,
	gauntletPopfileName,
	gauntletTankCap,
	gauntletTemplate,
	gauntletTierOf,
	gauntletWaveBudget,
	generateGauntletMission,
	MVM_ROBOTS,
	parseGauntletSeed,
	parsePopKv,
	renderGauntletPopfile,
	rollGauntletMissionSeed,
} from "../src/index";
import { seededRandom } from "../src/lib/seeded";
import { GAUNTLET_MAP_ROUTES } from "../src/gauntlet-map-routes.generated";

const TIERS: GauntletTier[] = [0, 1, 2, 3];
const MAPS = GAUNTLET_MAP_ROUTES.map((routes) => routes.map);
const random = seededRandom("gauntlet-procgen-test");
const seeds = TIERS.flatMap((tier) =>
	Array.from({ length: GAUNTLET_MAX_MERCS }, (_, index) =>
		rollGauntletMissionSeed(index + 1, tier, random)
	)
);

describe("gauntlet seeds", () => {
	test("a seed reads back to its squad, tier and random part", () => {
		for (const seed of seeds) {
			expect(parseGauntletSeed(seed.code)).toEqual(seed);
			expect(
				parseGauntletSeed(formatGauntletSeed(seed.code).toLowerCase())
			).toEqual(seed);
		}
		const top = encodeGauntletSeed(6, 3, 2 ** 35 - 1);
		expect(top.code).toHaveLength(8);
		expect(parseGauntletSeed(top.code)?.salt).toBe(2 ** 35 - 1);
	});

	test("typed seeds forgive I, L and O, and refuse what is not a seed", () => {
		const seed = encodeGauntletSeed(3, 2, 1_234_567);
		const typed = seed.code.replaceAll("1", "l").replaceAll("0", "o");
		expect(parseGauntletSeed(typed)?.code).toBe(seed.code);
		expect(parseGauntletSeed("ABC")).toBeNull();
		expect(parseGauntletSeed("ABCD-EFGU")).toBeNull();
		// 7 or 8 mercs do not exist.
		expect(parseGauntletSeed("00000007")).toBeNull();
	});

	test("the tier is the playlist mission's stock difficulty", () => {
		expect(gauntletTierOf("mvm_decoy")).toBe(0);
		expect(gauntletTierOf("mvm_decoy_expert1")).toBe(3);
		expect(gauntletTierOf("not_a_mission")).toBe(0);
	});
});

describe("gauntlet mission generator", () => {
	test("the same seed builds the same popfile, and seeds differ", () => {
		const seed = seeds[13]?.code ?? "";
		for (const map of MAPS) {
			const first = generateGauntletMission(seed, map);
			const again = generateGauntletMission(seed, map);
			expect(first).not.toBeNull();
			expect(renderGauntletPopfile(first!)).toBe(renderGauntletPopfile(again!));
		}
		const texts = new Set(
			seeds.map((entry) =>
				renderGauntletPopfile(generateGauntletMission(entry, "mvm_decoy")!)
			)
		);
		expect(texts.size).toBe(seeds.length);
	});

	test("maps it has no routes for get no mission", () => {
		expect(generateGauntletMission(seeds[0]!, "mvm_not_a_map")).toBeNull();
		expect(generateGauntletMission("seed", "mvm_decoy")).toBeNull();
	});

	test("every robot is a TF2 template with an icon the roster knows", () => {
		const icons = new Set(MVM_ROBOTS.map((robot) => robot.icon));
		for (const robot of GAUNTLET_ROBOTS) {
			if (!robot.template.startsWith("@")) {
				const template = gauntletTemplate(robot.template);
				expect(template, robot.template).toBeDefined();
				expect(template?.giant, robot.template).toBe(robot.kind !== "common");
				expect(template?.boss, robot.template).toBe(robot.kind === "boss");
			}
			expect(icons.has(gauntletIcon(robot.template)), robot.template).toBe(
				true
			);
			expect(robot.cost).toBeGreaterThan(0);
		}
	});

	for (const tier of TIERS) {
		test(`tier ${tier}: budgets, caps and credits hold for every squad size`, () => {
			for (const map of MAPS) {
				for (const seed of seeds.filter((entry) => entry.tier === tier)) {
					const mission = generateGauntletMission(seed, map)!;
					expect(mission.waves).toHaveLength(GAUNTLET_PROCGEN_WAVES);
					const routes = gauntletMapRoutes(map)!;
					const giantCap = gauntletGiantCap(tier, seed.mercs);
					for (const wave of mission.waves) {
						const label = `${map} ${seed.code} wave ${wave.wave}`;
						const budget = gauntletWaveBudget(tier, seed.mercs, wave.wave);
						const spent = wave.spawns.reduce(
							(sum, spawn) => sum + spawn.cost,
							0
						);
						expect(wave.budget, label).toBe(budget);
						expect(spent, label).toBeLessThanOrEqual(budget);
						expect(spent, label).toBeGreaterThanOrEqual(budget - 12);
						expect(wave.currency, label).toBeGreaterThanOrEqual(
							gauntletMinCurrency(tier, wave.wave)
						);
						expect(
							wave.spawns.reduce((sum, spawn) => sum + spawn.currency, 0),
							label
						).toBe(wave.currency);
						const big = wave.spawns.filter(
							(spawn) => spawn.kind === "giant" || spawn.kind === "boss"
						);
						for (const [index, spawn] of big.entries()) {
							expect(spawn.maxActive, label).toBeLessThanOrEqual(giantCap);
							if (index > 0) {
								expect(spawn.waitForAllDead, label).toBe(big[index - 1]?.name);
							}
						}
						const bosses = wave.spawns.filter((spawn) => spawn.kind === "boss");
						expect(bosses.length, label).toBeLessThanOrEqual(1);
						const tanks = wave.spawns.filter((spawn) => spawn.kind === "tank");
						if (wave.wave % GAUNTLET_BOSS_EVERY === 0) {
							expect(wave.halloweenBoss).toBe(true);
							expect(bosses.length + tanks.length, label).toBe(0);
						}
						for (const tank of tanks) {
							expect(tank.maxActive, label).toBeLessThanOrEqual(
								gauntletTankCap(tier, seed.mercs)
							);
							expect(routes.tankPaths.map((path) => path.name)).toContain(
								tank.tank?.path ?? ""
							);
						}
						const commons = wave.spawns.filter(
							(spawn) => spawn.kind === "common"
						);
						const commonCap = gauntletCommonCap(tier, seed.mercs);
						for (const [index, spawn] of commons.entries()) {
							expect(spawn.maxActive * 2, label).toBeLessThanOrEqual(commonCap);
							if (index >= 2) {
								expect(spawn.waitForAllDead, label).toBe(
									commons[index - 2]?.name
								);
							}
						}
						const support = mission.support.reduce(
							(sum, entry) => sum + entry.desiredCount,
							0
						);
						expect(commonCap + giantCap + support, label).toBeLessThanOrEqual(
							GAUNTLET_ROBOT_LIMIT
						);
						for (const spawn of wave.spawns) {
							expect(spawn.spawnCount, label).toBeLessThanOrEqual(
								spawn.maxActive
							);
							expect(spawn.maxActive, label).toBeLessThanOrEqual(spawn.count);
						}
					}
				}
			}
		});
	}

	test("bigger squads and higher tiers get bigger waves", () => {
		expect(gauntletWaveBudget(0, 6, 1)).toBeGreaterThan(
			gauntletWaveBudget(0, 1, 1)
		);
		expect(gauntletWaveBudget(3, 4, 1)).toBeGreaterThan(
			gauntletWaveBudget(0, 4, 1)
		);
		expect(gauntletWaveBudget(1, 4, 9)).toBeGreaterThan(
			gauntletWaveBudget(1, 4, 2)
		);
		expect(gauntletGiantCap(0, 1)).toBe(1);
		expect(gauntletGiantCap(3, 6)).toBe(4);
	});

	test("a map without tank paths never gets a tank", () => {
		const routes = GAUNTLET_MAP_ROUTES.find(
			(entry) => entry.tankPaths.length === 0
		);
		expect(routes).toBeDefined();
		for (const seed of seeds) {
			const mission = generateGauntletMission(seed, routes!.map)!;
			const tanks = mission.waves.flatMap((wave) =>
				wave.spawns.filter((spawn) => spawn.kind === "tank")
			);
			expect(tanks).toHaveLength(0);
		}
	});
});

describe("gauntlet popfiles", () => {
	test("every rendered mission parses and names only real spawns, paths and templates", () => {
		for (const map of MAPS) {
			for (const seed of seeds) {
				const mission = generateGauntletMission(seed, map)!;
				const text = renderGauntletPopfile(mission);
				expect(
					checkGauntletPopfile(text, mission.routes),
					`${map} ${seed.code}`
				).toEqual([]);
				expect(text.split("\n")[0]).toBe(gauntletPopfileHeader(mission));
				expect(text.trimEnd().endsWith("}")).toBe(true);
			}
		}
	});

	test("the checker catches what TF2 would not load", () => {
		const mission = generateGauntletMission(seeds[20]!, "mvm_decoy")!;
		const text = renderGauntletPopfile(mission);
		expect(
			checkGauntletPopfile(text.slice(0, -3), mission.routes)[0]
		).toContain("does not parse");
		const where = mission.waves[0]!.spawns.find((spawn) => spawn.where)!.where;
		const moved = text.replace(`Where "${where}"`, 'Where "spawnbot_made_up"');
		expect(checkGauntletPopfile(moved, mission.routes).join()).toContain(
			"spawnbot_made_up"
		);
		const unknown = text.replace(
			/Template "T_TFBot_[A-Za-z_]+"/,
			'Template "T_TFBot_Made_Up"'
		);
		expect(checkGauntletPopfile(unknown, mission.routes).join()).toContain(
			"T_TFBot_Made_Up"
		);
	});

	test("the checker fails an unbounded wave (#57)", () => {
		const mission = generateGauntletMission(seeds[20]!, "mvm_bigrock")!;
		const text = renderGauntletPopfile(mission);
		expect(checkGauntletPopfile(text, mission.routes)).toEqual([]);
		const endless = text.replace(/TotalCount (\d+|"\d+")/, "Support 1");
		expect(checkGauntletPopfile(endless, mission.routes).join()).toContain(
			"Support spawns without end"
		);
		const empty = text.replace(/TotalCount (\d+|"\d+")/g, "TotalCount 0");
		expect(checkGauntletPopfile(empty, mission.routes).join()).toContain(
			"no robot for the wave bar to count"
		);
	});

	test("the file name and header carry the map and the seed", () => {
		const mission = generateGauntletMission(seeds[5]!, "mvm_coaltown")!;
		const name = gauntletPopfileName("mvm_coaltown", mission.code);
		expect(name).toBe(`mvm_coaltown_gauntlet_${mission.code.toLowerCase()}`);
		const root = parsePopKv(renderGauntletPopfile(mission));
		expect(root[0]?.[0]).toBe("WaveSchedule");
		expect(gauntletPopfileHeader(mission)).toBe(
			`// renown-gauntlet v1 ${mission.code} mvm_coaltown ${GAUNTLET_PROCGEN_WAVES}`
		);
	});
});
