import { describe, expect, test } from "bun:test";

import {
	HALLOWEEN_BOSS_CLASS,
	HALLOWEEN_BOSS_ID_PREFIX,
	HALLOWEEN_BOSSES,
} from "../src/index";
import { defined, numbers, pluginSource, texts } from "./plugin-source";

// The plugin keeps its own copy of the roster, because SourcePawn cannot read
// this package. The API refuses a boss whose id and name differ from the
// roster's, so a copy that drifts would silently empty the Book's boss pages.
// These tests read the plugin source and fail when the two disagree.

const bosses = pluginSource("bosses.inc");
const robots = pluginSource("robots.inc");

describe("the plugin's Halloween bosses match the roster", () => {
	test("game ids, Book ids and names", () => {
		expect(texts(bosses, "g_RenownBossIds")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.gameId)
		);
		expect(texts(bosses, "g_RenownBossBookIds")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.id)
		);
		expect(texts(bosses, "g_RenownBossBookNames")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.name)
		);
		expect(texts(bosses, "g_RenownBossTitles")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.title)
		);
		expect(texts(bosses, "g_RenownBossClassnames")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.entity)
		);
	});

	test("health", () => {
		expect(numbers(bosses, "g_RenownBossBaseHealth")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.baseHealth)
		);
		expect(numbers(bosses, "g_RenownBossHealthPerMerc")).toEqual(
			HALLOWEEN_BOSSES.map((boss) => boss.healthPerMerc)
		);
	});

	test("every Book model is one the plugin precaches", () => {
		const precached = texts(bosses, "g_RenownBossModels");
		for (const boss of HALLOWEEN_BOSSES) {
			expect(precached).toContain(boss.model);
		}
	});

	test("the report class and the closed id prefix", () => {
		const classIds = texts(robots, "g_RobotClassIds");
		const logClass = Number(defined(bosses, "RENOWN_BOSS_LOG_CLASS"));
		expect(classIds[logClass]).toBe(HALLOWEEN_BOSS_CLASS);
		expect(Number(defined(robots, "RENOWN_ROBOT_CLASS_HALLOWEEN"))).toBe(
			logClass
		);
		expect(defined(robots, "RENOWN_ROBOT_HALLOWEEN_PREFIX")).toBe(
			HALLOWEEN_BOSS_ID_PREFIX
		);
	});
});
