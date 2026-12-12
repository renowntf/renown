// The Enemies chapter: the Halloween bosses that crash a wave, then every
// robot Gray Mann sends, by kind.

import type { MvmRobotKind, PortalSnapshot } from "@renown/game-data";
import {
	COLLECTOR_POINTS,
	HALLOWEEN_BOSS_POINTS,
	HALLOWEEN_BOSSES,
	MVM_MISSIONS,
	MVM_ROBOTS,
} from "@renown/game-data";

import type { RobotLogMap } from "../use-robot-log";
import { missionClears } from "./collector-book-helpers";
import type { BookChapter, BookItem, BookSet } from "./collector-book-types";
import { ROBOT_KIND_LABELS, robotIcon } from "./robot-dossier";
import { ROBOT_SETS, robotFileNumber } from "./robot-file-numbers";
import { formatNumber } from "./shared";

const ROBOT_TONES: Record<MvmRobotKind, string> = {
	boss: "var(--q-unusual)",
	giant: "var(--q-strange)",
	robot: "var(--rn-blu)",
	support: "var(--q-normal)",
	tank: "var(--q-normal)",
};

const BOSS_TONE = "var(--q-haunted)";

/** Every robot Gray Mann sends, by name, read from TF2's own population
 * files. A robot is seen once it walks in on a merc's wave, and collected
 * once the merc helps destroy one, both from the game's robot log. Clearing
 * a mission collects nothing by itself. */
export function robotsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	log: RobotLogMap | null
): BookChapter {
	const { isCleared } = missionClears(snapshot, authenticated);
	const cleared = new Set(
		MVM_MISSIONS.filter((mission) => isCleared(mission.id)).map(
			(mission) => mission.id
		)
	);
	const missionName = (id: string) =>
		MVM_MISSIONS.find((mission) => mission.id === id)?.name ?? id;
	const sets: BookSet[] = ROBOT_SETS.map((set) => ({
		id: set.id,
		items: MVM_ROBOTS.filter((robot) => set.kinds.includes(robot.kind)).map(
			(robot): BookItem => {
				const number = robotFileNumber(robot.id) ?? 0;
				const seenIn = robot.missions.filter((m) =>
					cleared.has(m.missionId)
				).length;
				// Only the game's own log counts: seen when it walked in on
				// your wave, collected once you helped destroy one.
				const line = authenticated ? log?.get(robot.id) : undefined;
				const collected = (line?.destroyed ?? 0) > 0;
				const seen = collected || (line?.seen ?? 0) > 0;
				const first = robot.missions[0];
				const others = robot.missions.length - 1;
				const where = first
					? `${missionName(first.missionId)}${others > 0 ? ` or ${others} other ${others === 1 ? "mission" : "missions"}` : ""}`
					: "";
				const health =
					robot.health > 0
						? `${robot.className} with ${formatNumber(robot.health)} health`
						: "The bomb tank";
				let how = "Not in any mission.";
				if (seen) {
					how = "Seen on your wave. Help destroy one to collect it.";
				} else if (first) {
					how = `Walks in on ${where}. See it on your wave, then help destroy one to collect it.`;
				}
				return {
					count: line?.destroyed,
					detail: `${health}. Walks in on ${robot.missions.length} ${robot.missions.length === 1 ? "mission" : "missions"}.`,
					how,
					id: `robot-${robot.id}`,
					image: robotIcon(robot),
					kind: ROBOT_KIND_LABELS[robot.kind],
					label: robot.name,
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
			}
		),
		title: set.title,
	}));
	return {
		blurb:
			"Everyone who fights you. Every robot Gray Mann sends, by the name it walks in under, read straight from TF2's own mission files, and the Halloween bosses that crash a wave. A robot shows up here once it walks in on your wave, and it is collected once you help destroy one. Open a robot to turn its model and see where it walks in.",
		id: "robots",
		label: "Enemies",
		sets: [bossesSet(authenticated, log), ...sets],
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
					: "Turns up on Expeditions after every 4th cleared wave, and every 2nd wave when Haunted is on. Be on RED when it arrives.",
				id: `boss-${boss.gameId}`,
				image: `/assets/renown/bosses/${boss.gameId}.png`,
				kind:
					boss.targets === "mercs"
						? "Halloween boss · fights for BLU"
						: "Halloween boss · hits anyone",
				label: boss.name,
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
