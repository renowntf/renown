import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { AOT_ONLY_ROBOTS, AOT_ROBOTS } from "./aot-robots";
import { CHAT_EMOTES } from "./chat-emotes";
import { MVM_MISSIONS } from "./mvm-missions";
import { MVM_ROBOTS, robotById, robotsOfMission } from "./mvm-robots";
import {
	bossHeadStill,
	HEAD_STILL_STAND_INS,
	loadoutInSeasonHat,
	ROBOT_ICON_STAND_INS,
	robotHeadBadge,
	robotHeadLooks,
	robotHeadOnWave,
	robotHeadStill,
	robotIconUrl,
	robotNameOnWave,
} from "./robot-head-stills";
import { ROBOT_HEAD_STILLS_URL, robotHeadStillUrl } from "./robot-head-urls";
import { ROBOT_HEAD_KINDS, robotHeadArt, robotHeadKind } from "./robot-heads";

// Every robot the site shows by its head has a still of that head
// (tools/robot-heads-render.ts draws them, tools/tf-assets keeps them).

const MANIFEST = readFileSync(
	join(import.meta.dir, "../../../tools/tf-assets/manifest.txt"),
	"utf8"
);
const still = (id: string, missionId?: string) => {
	const robot = robotById(id);
	if (!robot) {
		throw new Error(`No robot ${id}`);
	}
	return robotHeadStill(robot, missionId);
};

describe("robot head stills", () => {
	test("every look has its still in both sizes", () => {
		const missing = [...robotHeadLooks().keys()]
			.map((look) => HEAD_STILL_STAND_INS[look] ?? look)
			.flatMap((look) =>
				[robotHeadStillUrl(look), robotHeadStillUrl(look, "large")].filter(
					(url) => !MANIFEST.includes(`  apps/web/public${url}\n`)
				)
			);
		// Draw it with tools/robot-heads-render.ts.
		expect(missing).toEqual([]);
	});

	test("a stand-in only stands in for a look with no still yet", () => {
		const looks = new Set(robotHeadLooks().keys());
		for (const [look, standIn] of Object.entries(HEAD_STILL_STAND_INS)) {
			// A look no robot has any more: drop its stand-in.
			expect(looks).toContain(look);
			// Drawn now: drop its stand-in.
			expect(MANIFEST).not.toContain(
				`  apps/web/public${robotHeadStillUrl(look)}\n`
			);
			expect(MANIFEST).toContain(
				`  apps/web/public${robotHeadStillUrl(standIn, "large")}\n`
			);
		}
		for (const [icon, standIn] of Object.entries(ROBOT_ICON_STAND_INS)) {
			expect(MANIFEST).not.toContain(
				`  apps/web/public${robotIconUrl(icon)}\n`
			);
			expect(MANIFEST).toContain(`  apps/web/public${robotIconUrl(standIn)}\n`);
		}
	});

	test("every robot only AOT has gets a head still", () => {
		expect(AOT_ONLY_ROBOTS.length).toBeGreaterThan(0);
		for (const robot of AOT_ONLY_ROBOTS) {
			expect(MANIFEST).toContain(`  apps/web/public${robotHeadStill(robot)}\n`);
		}
	});

	test("a robot on a mission has a still of what that mission gives it", () => {
		const looks = new Set(
			[...robotHeadLooks().keys()].map((look) => robotHeadStillUrl(look))
		);
		for (const mission of MVM_MISSIONS) {
			for (const { robot } of robotsOfMission(mission.id)) {
				expect(looks).toContain(robotHeadStill(robot, mission.id));
			}
		}
	});

	test("a head wears its robot's own cosmetics", () => {
		expect(still("captain-punch")).toBe(
			`${ROBOT_HEAD_STILLS_URL}/heavy_boss.trn_heavy_knight.webp`
		);
		expect(still("sergeant-crits")).toBe(
			`${ROBOT_HEAD_STILLS_URL}/soldier_boss.soldier_viking.webp`
		);
		// Three Giant Heavies, three hats.
		expect(
			new Set(
				[
					"giant-heavy",
					"giant-deflector-heavy",
					"giant-heal-on-kill-heavy",
				].map((id) => still(id))
			).size
		).toBe(3);
		expect(still("tank")).toBe(`${ROBOT_HEAD_STILLS_URL}/tank.webp`);
	});

	test("a community boss wears the season's hat in place of its own", () => {
		const head = (id: string, inSeasonHat: boolean) =>
			bossHeadStill(robotById(id) ?? { loadout: null }, inSeasonHat);
		expect(head("giant-heavy", true)).toBe(
			`${ROBOT_HEAD_STILLS_URL}/heavy_boss.xms_santa_hat_heavy.webp`
		);
		expect(head("captain-punch", true)).toBe(head("giant-heavy", true));
		expect(head("captain-punch", false)).toBe(still("captain-punch"));
		// No head to put a hat on.
		expect(head("tank", true)).toBe(still("tank"));
		expect(head("sentry-buster", true)).toBe(still("sentry-buster"));
		expect(loadoutInSeasonHat(null)).toBeNull();
	});

	test("every head of the Book is its robot's still", () => {
		for (const kind of ROBOT_HEAD_KINDS) {
			expect(robotHeadArt(kind)).toBe(still(kind.id));
		}
	});

	test("a Workshop robot's head keeps its class's icon", () => {
		const kind = robotHeadKind("cyber-scout:robot");
		expect(kind && robotHeadArt(kind)).toBe("/assets/renown/robots/scout.png");
	});

	test("every robot emote with a head is a still there is", () => {
		const heads = CHAT_EMOTES.filter((emote) =>
			emote.src.startsWith(ROBOT_HEAD_STILLS_URL)
		);
		expect(heads).toHaveLength(7);
		for (const emote of heads) {
			expect(MANIFEST).toContain(`  apps/web/public${emote.src}\n`);
		}
	});
});

describe("a head's badge", () => {
	test("every robot's head has its wave icon, on every mission, but the Tank", () => {
		const missing: string[] = [];
		for (const robot of [...MVM_ROBOTS, ...AOT_ROBOTS]) {
			for (const missionId of [
				undefined,
				...robot.missions.map((each) => each.missionId),
			]) {
				const badge = robotHeadBadge(robot, missionId);
				if (robot.kind === "tank") {
					expect(badge).toBeNull();
				} else if (
					!(badge && MANIFEST.includes(`  apps/web/public${badge}\n`))
				) {
					missing.push(`${robot.id} on ${missionId ?? "any"}: ${badge}`);
				}
			}
		}
		expect(missing).toEqual([]);
	});

	test("a mission's own icon tells its variant apart", () => {
		const giantHeavy = robotById("giant-heavy");
		if (!giantHeavy) {
			throw new Error("No robot giant-heavy");
		}
		const own = giantHeavy.missions.find(
			(each) => each.icon !== giantHeavy.icon
		);
		expect(own).toBeDefined();
		expect(robotHeadBadge(giantHeavy, own?.missionId)).toBe(
			`/assets/renown/robots/${own?.icon}.png`
		);
		expect(robotHeadBadge(giantHeavy)).toBe(
			`/assets/renown/robots/${giantHeavy.icon}.png`
		);
		const knight = robotById("demoknight");
		const demo = robotById("demoman");
		expect(knight && robotHeadBadge(knight)).not.toBe(
			demo && robotHeadBadge(demo)
		);
	});
});

describe("a robot's head on the live radar", () => {
	const nameOf = (id: string) =>
		MVM_MISSIONS.find((mission) => mission.id === id)?.name;

	test("the mission and the icon tell which robot it is", () => {
		expect(
			robotHeadOnWave({
				giant: true,
				icon: "heavy_chief",
				mapId: "mvm_bigrock",
				missionTitle: nameOf("mvm_bigrock_advanced2"),
			})
		).toBe(still("captain-punch"));
	});

	test("health tells apart two robots with one icon", () => {
		const title = nameOf("mvm_mannhattan_advanced2");
		const seen = (id: string) => {
			const robot = MVM_ROBOTS.find((each) => each.id === id);
			const sighting = robot?.missions.find(
				(each) => each.missionId === "mvm_mannhattan_advanced2"
			);
			return robotHeadOnWave({
				giant: true,
				icon: sighting?.icon,
				mapId: "mvm_mannhattan",
				maxHealth: sighting?.health,
				missionTitle: title,
			});
		};
		expect(seen("major-crits")).toBe(
			still("major-crits", "mvm_mannhattan_advanced2")
		);
		expect(seen("colonel-barrage")).toBe(
			still("colonel-barrage", "mvm_mannhattan_advanced2")
		);
	});

	test("a Demoknight goes by its own name, not its class (#180)", () => {
		const named = (
			icon: string,
			missionTitle = nameOf("mvm_decoy_intermediate")
		) =>
			robotNameOnWave({ giant: false, icon, mapId: "mvm_decoy", missionTitle });
		expect(named("demoknight")).toBe("Demoknight");
		expect(named("demo")).toBe("Demoman");
		expect(named("demoknight", "Somebody's own mission")).toBeNull();
	});

	test("a Workshop mission's robot gets no head", () => {
		expect(
			robotHeadOnWave({
				giant: false,
				icon: "scout",
				mapId: "mvm_bigrock",
				missionTitle: "Somebody's own mission",
			})
		).toBeNull();
		expect(
			robotHeadOnWave({
				giant: false,
				icon: undefined,
				mapId: "mvm_bigrock",
				missionTitle: nameOf("mvm_bigrock_advanced2"),
			})
		).toBeNull();
	});
});
