// The Enemies chapter: the Halloween bosses that crash a wave, then every
// robot Gray Mann sends, by kind, then the robots only Attack on Teufort
// sends. The robots come from the population files the game runs (stock and
// AOT, both sides), not from a list kept here.

import type {
	MvmRobotDefinition,
	MvmRobotKind,
	PortalSnapshot,
} from "@renown/game-data";
import {
	AOT_MISSION_ROUTES,
	AOT_ONLY_ROBOTS,
	AOT_POOL_ROUTES,
	aotSightingsOf,
	COLLECTOR_POINTS,
	HALLOWEEN_BOSS_POINTS,
	HALLOWEEN_BOSSES,
	MVM_MISSIONS,
	MVM_ROBOTS,
	robotHeadStill,
} from "@renown/game-data";

import type { RobotLogMap } from "../use-robot-log";
import { missionClears } from "./collector-book-helpers";
import { robotModesOf } from "./collector-book-modes";
import type { BookChapter, BookItem, BookSet } from "./collector-book-types";
import { ROBOT_KIND_LABELS } from "./robot-dossier";
import { ROBOT_SETS, robotFileNumber, robotsBySet } from "./robot-file-numbers";
import { robotMissionName } from "./robot-mission-name";
import { formatNumber } from "./shared";

const ROBOT_TONES: Record<MvmRobotKind, string> = {
	boss: "var(--q-unusual)",
	giant: "var(--q-strange)",
	robot: "var(--rn-blu)",
	support: "var(--q-normal)",
	tank: "var(--q-normal)",
};

const BOSS_TONE = "var(--q-haunted)";

/** "1 mission", "6 missions". */
function missionCount(count: number): string {
	return `${count} ${count === 1 ? "mission" : "missions"}`;
}

/** How to collect a robot: where it walks in, or what is left once seen. */
function robotHow(robot: MvmRobotDefinition, seen: boolean): string {
	if (seen) {
		return "Seen on your wave. Help destroy one to collect it.";
	}
	const [first] = robot.missions;
	if (!first) {
		return "Not in any mission.";
	}
	const others = robot.missions.length - 1;
	const more =
		others > 0
			? ` or ${others} other ${others === 1 ? "mission" : "missions"}`
			: "";
	return `Walks in on ${robotMissionName(first.missionId).name}${more}. See it on your wave, then help destroy one to collect it.`;
}

/** What a robot is and where it walks in, AOT's missions among them. */
function robotDetail(
	robot: MvmRobotDefinition,
	inAot: number,
	onlyAot: boolean
): string {
	const health =
		robot.health > 0
			? `${robot.className} with ${formatNumber(robot.health)} health`
			: "The bomb tank";
	let walks = `Walks in on ${missionCount(robot.missions.length)}.`;
	if (onlyAot) {
		walks = `Only Attack on Teufort sends it, on ${missionCount(inAot)}.`;
	} else if (inAot > 0) {
		walks += ` Attack on Teufort sends it on ${missionCount(inAot)} of them.`;
	}
	return `${health}. ${walks}`;
}

/** Every robot Gray Mann sends, by name, read from TF2's own population
 * files and Attack on Teufort's. A robot is seen once it walks in on a
 * merc's wave, and collected once the merc helps destroy one, both from the
 * game's robot log, on any mode and either side. Clearing a mission collects
 * nothing by itself. */
export function robotsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	log: RobotLogMap | null
): BookChapter {
	const { isCleared } = missionClears(snapshot, authenticated);
	const cleared = new Set(
		[
			...MVM_MISSIONS.map((mission) => mission.id),
			...[...AOT_MISSION_ROUTES, ...AOT_POOL_ROUTES].map(
				(route) => route.popfile
			),
		].filter((id) => isCleared(id))
	);
	/** A robot's entry. A stock robot AOT sends too walks in on both, and
	 * its file lists both; a robot only AOT has is all AOT. */
	const entry = (filed: MvmRobotDefinition, onlyAot: boolean): BookItem => {
		const aot = aotSightingsOf(filed.id);
		const stockSightings = onlyAot ? [] : filed.missions;
		const robot: MvmRobotDefinition =
			onlyAot || aot.length === 0
				? filed
				: { ...filed, missions: [...filed.missions, ...aot] };
		const number = robotFileNumber(robot.id) ?? 0;
		const seenIn = robot.missions.filter((m) =>
			cleared.has(m.missionId)
		).length;
		// Only the game's own log counts: seen when it walked in on your
		// wave, collected once you helped destroy one.
		const line = authenticated ? log?.get(robot.id) : undefined;
		const collected = (line?.destroyed ?? 0) > 0;
		const seen = collected || (line?.seen ?? 0) > 0;
		return {
			count: line?.destroyed,
			detail: robotDetail(robot, aot.length, onlyAot),
			how: robotHow(robot, seen),
			id: `robot-${robot.id}`,
			image: robotHeadStill(robot),
			kind: ROBOT_KIND_LABELS[robot.kind],
			label: robot.name,
			modes: robotModesOf(stockSightings, aot),
			number,
			owned: collected,
			points: COLLECTOR_POINTS.robot[robot.kind],
			progress: { goal: 2, value: (seen ? 1 : 0) + (collected ? 1 : 0) },
			progressText: line
				? `Seen ${formatNumber(line.seen)} · destroyed ${formatNumber(line.destroyed)}`
				: "Not seen yet",
			robot: { log: line, number, robot, seen, seenIn },
			seen,
			sound: "item-weapon",
			tone: ROBOT_TONES[robot.kind],
		};
	};
	const sets: BookSet[] = ROBOT_SETS.map((set) => ({
		id: set.id,
		items: MVM_ROBOTS.filter((robot) => set.kinds.includes(robot.kind)).map(
			(robot) => entry(robot, false)
		),
		title: set.title,
	}));
	const aotOnly: BookSet = {
		id: "robots-aot",
		items: robotsBySet(AOT_ONLY_ROBOTS).map((robot) => entry(robot, true)),
		title: "Attack on Teufort robots",
	};
	return {
		blurb:
			"Everyone who fights you. Every robot Gray Mann sends, by the name it walks in under, read straight from the mission files: TF2's own, and Attack on Teufort's on either side, Defend and Invasion alike. The Halloween bosses that crash a wave are here too. A robot shows up here once it walks in on your wave, and it is collected once you help destroy one. Open a robot to turn its model and see where it walks in.",
		id: "robots",
		label: "Enemies",
		sets: [bossesSet(authenticated, log), ...sets, aotOnly],
	};
}

/** The Halloween bosses: TF2's own Horsemann, MONOCULUS!, Merasmus and
 *  Skeleton King, who crash a wave as a side objective. Met when one turns
 *  up on your wave, defeated when you helped bring it down. */
function bossesSet(authenticated: boolean, log: RobotLogMap | null): BookSet {
	const full = HALLOWEEN_BOSS_POINTS.met + HALLOWEEN_BOSS_POINTS.defeated;
	return {
		id: "robots-halloween",
		items: HALLOWEEN_BOSSES.map((boss, index): BookItem => {
			const line = authenticated ? log?.get(boss.id) : undefined;
			const met = Boolean(line && line.seen > 0);
			const defeated = line?.destroyed ?? 0;
			const health = `${formatNumber(boss.baseHealth)} health, ${formatNumber(boss.healthPerMerc)} more for every merc`;
			let progressText = `Since ${boss.debut.event} ${boss.debut.year}, ${boss.debut.map}`;
			if (line) {
				progressText =
					defeated > 0
						? `Defeated ${formatNumber(defeated)} · met ${formatNumber(line.seen)}`
						: `Met ${formatNumber(line.seen)} · not defeated yet`;
			}
			return {
				boss: { gameId: boss.gameId, targets: boss.targets },
				count: defeated,
				detail: `${boss.about} ${health}.`,
				how: met
					? "Bring it down while it crashes your wave: hit it, or heal a merc who does, before its 2 minutes run out."
					: "Turns up on Expeditions every few minutes, more often when Haunted is on. Be on RED when it arrives.",
				id: `boss-${boss.gameId}`,
				image: `/assets/renown/bosses/${boss.gameId}.png`,
				kind:
					boss.targets === "mercs"
						? "Halloween boss · fights for BLU"
						: "Halloween boss · hits anyone",
				label: boss.name,
				modes: ["expeditions"],
				number: index + 1,
				owned: met,
				// Meeting it is worth some, the first defeat the rest.
				points: met && defeated === 0 ? HALLOWEEN_BOSS_POINTS.met : full,
				progress: { goal: 2, value: (met ? 1 : 0) + (defeated > 0 ? 1 : 0) },
				progressText,
				sound: "item-weapon",
				tone: BOSS_TONE,
			};
		}),
		title: "Halloween bosses",
	};
}
