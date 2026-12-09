import { describe, expect, test } from "bun:test";

import { buildRoster } from "../../../tools/robot-roster/build";
import {
	BOSS_HEALTH,
	kindOn,
	MVM_ROBOTS,
	type MvmRobotLoadout,
	robotById,
} from "../src/mvm-robots";

// One roster name can come with more than one health in one mission: TF2
// matches no case in names, so on Empire Escalation's wave 6 the Chief
// "Giant Heal-On-Kill Heavy" (60,000) and four gate bot "Giant Heal-on-Kill
// Heavy" (5,500) are one robot. The popfile decides per spawn: the row
// shows the usual health (most come with it) and keeps the highest as
// maxHealth, and its kind follows the usual spawn, so that robot is a 5,500
// giant with up to 60,000, not a 60,000 boss.

const POPFILE = `WaveSchedule
{
	Wave
	{
		WaveSpawn
		{
			TotalCount 1
			TFBot { Class Heavyweapons Name "Big Heal Heavy" Health 60000 Attributes MiniBoss ClassIcon heavy_crit }
		}
		WaveSpawn
		{
			TotalCount 4
			TFBot { Class Heavyweapons Name "Big heal heavy" Health 5500 Attributes MiniBoss ClassIcon heavy }
		}
	}
}
`;

const LOADOUT: MvmRobotLoadout = {
	held: "primary",
	items: [],
	model: "heavy_boss",
	pose: "primary",
	skin: "blu",
};

const roster = buildRoster(
	[{ id: "one", popfile: "one" }],
	(file) => {
		if (file !== "one.pop") {
			throw new Error(`no ${file}`);
		}
		return POPFILE;
	},
	() => LOADOUT
);

describe("a name with more than one health in a mission", () => {
	test("names that differ only by case are one robot", () => {
		expect(roster.map((row) => row.id)).toEqual(["big-heal-heavy"]);
	});

	test("the usual health shows, the highest is kept, the kind follows the usual", () => {
		const [row] = roster;
		expect(row).toMatchObject({
			health: 5500,
			kind: "giant",
			maxHealth: 60_000,
		});
		expect(row?.missions[0]).toMatchObject({
			count: 5,
			health: 5500,
			maxHealth: 60_000,
		});
	});
});

describe("the committed roster", () => {
	test("the Giant Heal-On-Kill Heavy is a 5,500 giant with up to 60,000", () => {
		const robot = robotById("giant-heal-on-kill-heavy");
		const row = robot?.missions.find(
			(m) => m.missionId === "mvm_mannhattan_advanced1"
		);
		expect(robot).toMatchObject({
			health: 5500,
			kind: "giant",
			maxHealth: 60_000,
		});
		expect(row).toMatchObject({ count: 5, health: 5500, maxHealth: 60_000 });
	});

	test("a giant name is a boss on the mission where its usual spawn has boss health", () => {
		const crits = robotById("major-crits");
		const on = (missionId: string) => {
			const row = crits?.missions.find((m) => m.missionId === missionId);
			if (!(crits && row)) {
				throw new Error(`no Major Crits on ${missionId}`);
			}
			return kindOn(crits, row);
		};
		expect(crits?.kind).toBe("giant");
		expect(on("mvm_mannhattan_advanced1")).toBe("giant");
		expect(on("mvm_mannhattan_advanced2")).toBe("boss");
	});

	test("every row's highest is above its usual, and every kind follows the usual", () => {
		const faults = MVM_ROBOTS.flatMap((robot) => [
			...(robot.maxHealth !== undefined && robot.maxHealth <= robot.health
				? [
						`${robot.id}: maxHealth ${robot.maxHealth} not above ${robot.health}`,
					]
				: []),
			...(robot.kind === "boss" && robot.health < BOSS_HEALTH
				? [`${robot.id}: a boss with ${robot.health}`]
				: []),
			...robot.missions.flatMap((m) =>
				m.maxHealth !== undefined && m.maxHealth <= m.health
					? [`${robot.id} on ${m.missionId}: maxHealth not above health`]
					: []
			),
		]);
		expect(faults).toEqual([]);
	});
});
