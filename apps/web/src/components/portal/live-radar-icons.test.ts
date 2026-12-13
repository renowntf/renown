import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
	RADAR_ICONS,
	radarClassIcon,
	radarIconUrl,
	radarRobotIcon,
} from "./live-radar-icons";

// The radar's markers wear TF2's scoreboard icons: a robot its own, or the
// nearest one the site has a picture of.

const FOLDER = join(import.meta.dir, "../../../public/assets/renown/robots");

describe("radar icons", () => {
	test("every listed icon has its picture, and every picture is listed", () => {
		const missing = [...RADAR_ICONS].filter(
			(icon) => !existsSync(join(FOLDER, `${icon}.png`))
		);
		// Export one with tools/robot-icons.py.
		expect(missing).toEqual([]);
		const unlisted = readdirSync(FOLDER)
			.filter((file) => file.endsWith(".png"))
			.map((file) => file.slice(0, -".png".length))
			.filter((icon) => !RADAR_ICONS.has(icon));
		expect(unlisted).toEqual([]);
	});

	test("a robot wears its own icon", () => {
		expect(radarRobotIcon("heavy_gru", "heavy", false)).toBe("heavy_gru");
		expect(radarRobotIcon("sentry_buster", "demoman", true)).toBe(
			"sentry_buster"
		);
		// The mission's word counts, even for a giant with a giant's picture.
		expect(radarRobotIcon("soldier_buff", "soldier", true)).toBe(
			"soldier_buff"
		);
	});

	test("an icon the site lacks falls back to the nearest one", () => {
		expect(radarRobotIcon("soldier_buff_package", "soldier", false)).toBe(
			"soldier_buff"
		);
		expect(radarRobotIcon("soldier_buff_package", "soldier", true)).toBe(
			"soldier_buff_giant"
		);
		expect(radarRobotIcon("heavy_gru_giant", "heavy", true)).toBe("heavy_gru");
		// Only the giant has a picture of the Huo-Long Heater.
		expect(radarRobotIcon("heavy_heater", "heavy", false)).toBe(
			"heavy_heater_giant"
		);
		expect(radarRobotIcon("pyro_dragon_fury_swordstone", "pyro", false)).toBe(
			"pyro"
		);
	});

	test("an unknown or missing icon falls back to the class", () => {
		expect(radarRobotIcon("noicon", "demoman", false)).toBe("demo");
		expect(radarRobotIcon(undefined, "soldier", true)).toBe("soldier_giant");
		expect(radarRobotIcon(undefined, "spy", true)).toBe("spy");
		expect(radarRobotIcon("", null, false)).toBeNull();
	});

	test("a merc wears its class's scoreboard icon", () => {
		expect(radarClassIcon("demoman")).toBe("demo");
		expect(radarClassIcon("medic")).toBe("medic");
		expect(radarClassIcon(null)).toBeNull();
		expect(radarIconUrl("demo")).toBe("/assets/renown/robots/demo.png");
	});
});
