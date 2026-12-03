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
import { formatNumber } from "./shared";

const ROBOT_TONES: Record<MvmRobotKind, string> = {
	boss: "var(--q-unusual)",
	giant: "var(--q-strange)",
	robot: "var(--rn-blu)",
	support: "var(--q-normal)",
	tank: "var(--q-normal)",
};

const ROBOT_SETS: readonly {
	id: string;
	kinds: readonly MvmRobotKind[];
	title: string;
}[] = [
	{ id: "robots-bosses", kinds: ["boss"], title: "Bosses" },
	{ id: "robots-giants", kinds: ["giant"], title: "Giants" },
	{ id: "robots-ranks", kinds: ["robot"], title: "The ranks" },
	{
		id: "robots-support",
		kinds: ["support", "tank"],
		title: "Support and Tank",
	},
];

const BOSS_TONE = "var(--q-haunted)";

/** Every robot Gray Mann sends, by name, read from TF2's own population
 * files. Clearing a mission logs every robot it sends. */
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
	// The Halloween bosses open the chapter, so the robots count on after them.
	let number = HALLOWEEN_BOSSES.length;
	const sets: BookSet[] = ROBOT_SETS.map((set) => ({
		id: set.id,
		items: MVM_ROBOTS.filter((robot) => set.kinds.includes(robot.kind)).map(
			(robot): BookItem => {
				number += 1;
				const seenIn = robot.missions.filter((m) =>
					cleared.has(m.missionId)
				).length;
				// The game's own log first; cleared missions fill in what the
				// log has not reported yet.
				const line = authenticated ? log?.get(robot.id) : undefined;
				const seen = Boolean(line) || seenIn > 0;
				const first = robot.missions[0];
				const others = robot.missions.length - 1;
				const health =
					robot.health > 0
						? `${robot.className} with ${formatNumber(robot.health)} health`
						: "The bomb tank";
				return {
					detail: `${health}. Walks in on ${robot.missions.length} ${robot.missions.length === 1 ? "mission" : "missions"}.`,
					how: first
						? `Clear ${missionName(first.missionId)}${others > 0 ? ` or ${others} other ${others === 1 ? "mission" : "missions"}` : ""}.`
						: "Not in any mission yet.",
					id: `robot-${robot.id}`,
					image: robotIcon(robot),
					kind: ROBOT_KIND_LABELS[robot.kind],
					label: robot.name,
					number,
					owned: seen,
					progress: { goal: 1, value: seen ? 1 : 0 },
					count: line?.destroyed,
					progressText: line
						? `Destroyed ${formatNumber(line.destroyed)} · seen ${formatNumber(line.seen)}`
						: `Logged in ${seenIn} of ${robot.missions.length} missions`,
					points: COLLECTOR_POINTS.robot[robot.kind],
					robot: { log: line, number, robot, seen, seenIn },
					sound: "item-weapon",
					tone: ROBOT_TONES[robot.kind],
				};
			}
		),
		title: set.title,
	}));
	return {
		blurb:
			"Everyone who fights you. Every robot Gray Mann sends, by the name it walks in under, read straight from TF2's own mission files, and the Halloween bosses that crash a wave. Clear a mission and every robot it sends is logged here. Open a robot to turn its model and see where it walks in.",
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
