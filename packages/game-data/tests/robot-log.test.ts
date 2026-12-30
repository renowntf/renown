import { describe, expect, test } from "bun:test";

import {
	currentRobotId,
	ROBOT_DESTROYED_EVENT,
	ROBOT_GAME_NAME_BYTES,
	ROBOT_ID_PATTERN,
	ROBOT_SEEN_EVENT,
	type RobotReportEntry,
	robotContractFilters,
	robotContractProblem,
	robotDisplayName,
	robotIdFromName,
	robotLogTotals,
	robotReportEntryProblem,
} from "../src/index";

// Example data only: the robot names below are made up or taken from stock
// population files.

describe("robotIdFromName", () => {
	test("joins words with single dashes, in lower case", () => {
		expect(robotIdFromName("Giant Rapid Fire Soldier", "soldier")).toBe(
			"giant-rapid-fire-soldier"
		);
		expect(robotIdFromName("HEAVYWEIGHT Champ", "heavy")).toBe(
			"heavyweight-champ"
		);
		expect(robotIdFromName("  Giant   Soldier  ", "soldier")).toBe(
			"giant-soldier"
		);
	});

	test("turns every run of punctuation into one dash", () => {
		expect(robotIdFromName("Sir Nukesalot!!", "demoman")).toBe("sir-nukesalot");
		expect(robotIdFromName("Major-League... Scout", "scout")).toBe(
			"major-league-scout"
		);
		expect(robotIdFromName("Giant_Burst_Fire 2", "soldier")).toBe(
			"giant-burst-fire-2"
		);
	});

	test("turns each non-ASCII letter into a dash", () => {
		expect(robotIdFromName("Über Medic", "medic")).toBe("ber-medic");
		expect(robotIdFromName("Crème Spy", "spy")).toBe("cr-me-spy");
		expect(robotIdFromName("日本", "pyro")).toBe("pyro");
	});

	test("a robot without a name is its class", () => {
		expect(robotIdFromName("TFBot", "scout")).toBe("scout");
		expect(robotIdFromName("tfbot", "medic")).toBe("medic");
		expect(robotIdFromName("", "heavy")).toBe("heavy");
		expect(robotIdFromName("   ", "heavy")).toBe("heavy");
		expect(robotIdFromName("!!!", "sniper")).toBe("sniper");
		expect(robotIdFromName(null, "pyro")).toBe("pyro");
		expect(robotIdFromName(undefined, "spy")).toBe("spy");
	});

	test("the plain Heavy is not a robot named Heavyweapons", () => {
		// TF2 gives an unnamed bot its class name, and the Heavy's is this one.
		expect(robotIdFromName("Heavyweapons", "heavy")).toBe("heavy");
		expect(robotIdFromName("HeavyWeapons", "heavy")).toBe("heavy");
		expect(robotIdFromName("Heavyweight Champ", "heavy")).toBe(
			"heavyweight-champ"
		);
		expect(currentRobotId("heavyweapons")).toBe("heavy");
		expect(currentRobotId("heavy")).toBe("heavy");
		expect(currentRobotId("giant-heavy")).toBe("giant-heavy");
	});

	test("reads only the bytes TF2 keeps of a name, with no trailing dash", () => {
		expect(ROBOT_GAME_NAME_BYTES).toBe(31);
		// The 31st byte is the space before "Soldier".
		const name = "Giant Example Rapid Fire Robot Soldier";
		expect(name.length).toBeGreaterThan(31);
		const id = robotIdFromName(name, "soldier");
		expect(id).toBe("giant-example-rapid-fire-robot");
		expect(id.endsWith("-")).toBe(false);
		expect(robotIdFromName("x".repeat(40), "scout")).toBe("x".repeat(31));
		const long = robotIdFromName("ab ".repeat(30), "scout");
		expect(long.length).toBeLessThanOrEqual(31);
		expect(long.endsWith("-")).toBe(false);
		expect(ROBOT_ID_PATTERN.test(long)).toBe(true);
		// A two-byte letter cut in half is still one dash, then trimmed.
		expect(robotIdFromName(`${"a".repeat(30)}é`, "scout")).toBe("a".repeat(30));
	});
});

describe("robotDisplayName", () => {
	test("shows the name, or the class when there is none", () => {
		expect(robotDisplayName("  Giant Soldier ", "soldier")).toBe(
			"Giant Soldier"
		);
		expect(robotDisplayName("TFBot", "demoman")).toBe("Demoman");
		expect(robotDisplayName("", "tank")).toBe("Tank");
		expect(robotDisplayName(null, "heavy")).toBe("Heavy");
		expect(robotDisplayName("Heavyweapons", "heavy")).toBe("Heavy");
	});
});

describe("robot contracts", () => {
	test("robotContractFilters writes the filters the plugin reads", () => {
		expect(robotContractFilters({})).toEqual({});
		expect(
			robotContractFilters({
				boss: false,
				giant: true,
				icon: "heavy_deflector",
				robot: "giant-deflector-heavy",
				robotClass: "heavy",
			})
		).toEqual({
			boss: "0",
			giant: "1",
			robot: "giant-deflector-heavy",
			robot_class: "heavy",
			robot_icon: "heavy_deflector",
		});
	});

	test("robotContractProblem accepts sound filters", () => {
		expect(
			robotContractProblem(ROBOT_DESTROYED_EVENT, {
				giant: "1",
				robot_class: "soldier",
				wave: "3",
			})
		).toBeUndefined();
		expect(
			robotContractProblem(ROBOT_SEEN_EVENT, { robot: "tank" })
		).toBeUndefined();
	});

	test("robotContractProblem says what is wrong", () => {
		expect(robotContractProblem("player_death", {})).toBe(
			"Not a robot contract event"
		);
		expect(robotContractProblem(ROBOT_SEEN_EVENT, { colour: "red" })).toBe(
			'Unknown robot filter "colour"'
		);
		expect(
			robotContractProblem(ROBOT_SEEN_EVENT, { robot: "Giant Soldier" })
		).toBe("The robot filter is not a robot id");
		expect(
			robotContractProblem(ROBOT_SEEN_EVENT, { robot_class: "civilian" })
		).toBe("The robot_class filter is not a class");
		expect(robotContractProblem(ROBOT_SEEN_EVENT, { giant: "yes" })).toBe(
			'The giant filter is "1" or "0"'
		);
		expect(robotContractProblem(ROBOT_SEEN_EVENT, { boss: "2" })).toBe(
			'The boss filter is "1" or "0"'
		);
		expect(
			robotContractProblem(
				ROBOT_DESTROYED_EVENT,
				robotContractFilters({
					boss: true,
					giant: true,
					icon: "tank",
					robot: "tank",
					robotClass: "tank",
				})
			)
		).toBe("A contract holds at most four filters");
	});
});

function entry(fields: Partial<RobotReportEntry> = {}): RobotReportEntry {
	return {
		boss: false,
		class: "soldier",
		destroyed: 0,
		giant: true,
		icon: "soldier_spammer",
		id: "giant-rapid-fire-soldier",
		name: "Giant Rapid Fire Soldier",
		seen: 1,
		...fields,
	};
}

describe("robotReportEntryProblem", () => {
	test("accepts an entry whose id matches its name", () => {
		expect(robotReportEntryProblem(entry())).toBeUndefined();
		expect(
			robotReportEntryProblem(
				entry({ class: "scout", id: "scout", name: "TFBot" })
			)
		).toBeUndefined();
		expect(
			robotReportEntryProblem(
				entry({
					class: "tank",
					destroyed: 1,
					id: "tank",
					name: "Tank",
					seen: 0,
				})
			)
		).toBeUndefined();
	});

	test("accepts the plain Heavy under its old id and its own", () => {
		for (const id of ["heavyweapons", "heavy"]) {
			for (const name of ["Heavyweapons", "Heavy"]) {
				expect(
					robotReportEntryProblem(entry({ class: "heavy", id, name }))
				).toBeUndefined();
			}
		}
	});

	test("refuses an id another name gives", () => {
		expect(robotReportEntryProblem(entry({ id: "giant-soldier" }))).toBe(
			"Robot id does not match its name"
		);
		expect(
			robotReportEntryProblem(entry({ class: "tank", id: "boss-tank" }))
		).toBe("A Tank is logged as the tank");
		expect(robotReportEntryProblem(entry({ id: "tank" }))).toBe(
			"Robot id does not match its name"
		);
	});

	test("a Halloween boss goes by its own rules", () => {
		const merasmus = entry({
			boss: true,
			class: "halloween",
			destroyed: 1,
			giant: false,
			icon: "",
			id: "halloween-merasmus",
			name: "Merasmus",
		});
		expect(robotReportEntryProblem(merasmus)).toBeUndefined();
		// Not the id its name would give a robot, and still not a robot.
		expect(robotReportEntryProblem({ ...merasmus, id: "merasmus" })).toBe(
			"Not a Halloween boss"
		);
		expect(robotReportEntryProblem({ ...merasmus, name: "Wizard" })).toBe(
			"Halloween boss name does not match its id"
		);
	});

	test("a robot cannot take a Halloween boss id", () => {
		expect(
			robotReportEntryProblem(
				entry({ id: "halloween-merasmus", name: "Halloween Merasmus" })
			)
		).toBe("Only a Halloween boss has a Halloween boss id");
		expect(
			robotReportEntryProblem(
				entry({ class: "tank", id: "halloween-tank", name: "Tank" })
			)
		).toBe("Only a Halloween boss has a Halloween boss id");
	});

	test("refuses an entry that reports nothing", () => {
		expect(robotReportEntryProblem(entry({ destroyed: 0, seen: 0 }))).toBe(
			"Robot entry reports nothing"
		);
	});
});

describe("robotLogTotals", () => {
	test("adds up the log", () => {
		expect(robotLogTotals([])).toEqual({
			destroyed: 0,
			kindsDestroyed: 0,
			kindsSeen: 0,
			seen: 0,
		});
		expect(
			robotLogTotals([
				{ destroyed: 3, seen: 10 },
				{ destroyed: 0, seen: 4 },
				{ destroyed: 1, seen: 1 },
			])
		).toEqual({ destroyed: 4, kindsDestroyed: 2, kindsSeen: 3, seen: 15 });
	});
});
