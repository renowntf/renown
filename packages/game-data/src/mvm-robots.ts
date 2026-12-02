// The robots of Mann vs. Machine, read from TF2's own population files: who
// they are by name, what they look like on the wave bar, and where they walk.
// tools/robot-roster.ts writes the roster; this file adds the bounties.

import { MVM_MISSIONS, type MvmMissionDefinition } from "./mvm-missions";
import { MVM_ROBOTS_GENERATED } from "./mvm-robots.generated";

/** boss: a named giant with 20,000 health or more. support: only comes in
 * on a mission timer (Sentry Buster, snipers, spies, engineers). */
export type MvmRobotKind = "boss" | "giant" | "robot" | "support" | "tank";

export interface MvmRobotSighting {
	/** About how many come in one run, from the popfile's counts. 0 for
	 * support robots, which come on a timer. */
	count: number;
	missionId: string;
	/** The waves it walks in, from 1. */
	waves: readonly number[];
}

export interface MvmRobotDefinition {
	/** null for the Tank. */
	className: string | null;
	/** The most health it has anywhere. 0 for the Tank, which varies. */
	health: number;
	/** The wave bar icon, TF2's leaderboard_class_<icon>. */
	icon: string;
	id: string;
	kind: MvmRobotKind;
	missions: readonly MvmRobotSighting[];
	/** The name TF2 gives it in the kill feed. */
	name: string;
}

export const MVM_ROBOTS: readonly MvmRobotDefinition[] = MVM_ROBOTS_GENERATED;

const ROBOTS_BY_ID = new Map(MVM_ROBOTS.map((robot) => [robot.id, robot]));

export function robotById(id: string): MvmRobotDefinition | undefined {
	return ROBOTS_BY_ID.get(id);
}

/** The robots one mission sends, toughest first. */
export function robotsOfMission(
	missionId: string
): { robot: MvmRobotDefinition; sighting: MvmRobotSighting }[] {
	return MVM_ROBOTS.flatMap((robot) => {
		const sighting = robot.missions.find((m) => m.missionId === missionId);
		return sighting ? [{ robot, sighting }] : [];
	}).sort(
		(a, b) =>
			KIND_RANK[a.robot.kind] - KIND_RANK[b.robot.kind] ||
			b.robot.health - a.robot.health
	);
}

const KIND_RANK: Record<MvmRobotKind, number> = {
	boss: 0,
	giant: 1,
	robot: 3,
	support: 4,
	tank: 2,
};

// ---------- Bounties: contracts that name a robot ----------
//
// A bounty is a TF2 campaign contract: it is worth 100 Contract Points (CP).
// Its primary objective pays CP for every one of its robot you help destroy.
// Up to two bonus objectives pay more CP a few times each ("x/3"), such as
// destroying it as the class that counters it. The rows follow Engineering's
// contract points: the bonus rows name the bounty as `parent`.

/** The plugin's event when mercs help destroy a robot (kill, assist or
 * damage). Filters: robot (the robot's id), robot_class, robot_icon, giant,
 * boss, wave, attacker_class. */
import { ROBOT_DESTROYED_EVENT } from "./robot-log";

export { ROBOT_DESTROYED_EVENT };

/** Contract Points a bounty is worth. */
export const BOUNTY_POINTS = 100;

/** A robot's id as the game makes it: lower case, other characters to one
 * dash, from the first 31 bytes of its name (TF2 cuts names there). */
export function robotGameId(name: string): string {
	const bytes = new TextEncoder().encode(name).subarray(0, 31);
	const text = new TextDecoder().decode(bytes);
	return text
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, "-")
		.replaceAll(/^-|-$/g, "");
}

export interface MvmBountyObjective {
	description: string;
	event: typeof ROBOT_DESTROYED_EVENT;
	filters: Readonly<Record<string, string>>;
	id: string;
	/** CP each count adds to the bounty. */
	points: number;
	/** How many times it can count: TF2's "x/3". */
	times: number;
	title: string;
}

export interface MvmRobotBounty {
	actorField: "all";
	actorType: "auto";
	amountField: "";
	cadence: "season";
	description: string;
	event: typeof ROBOT_DESTROYED_EVENT;
	filters: Readonly<Record<string, string>>;
	/** Contract Points to finish it. */
	goal: number;
	id: string;
	/** How many of the robot the primary objective alone needs. */
	kills: number;
	mapId: string;
	mission: string;
	mode: "rift";
	/** The bonus objectives, as rows with `parent` = this bounty's id. */
	objectives: readonly MvmBountyObjective[];
	/** CP per robot destroyed. */
	points: number;
	progress: number;
	reward: {
		badge: string;
		bonusXp: number;
		cosmetic: string;
		title: string;
	};
	/** The robot the bounty names, as the roster's id. */
	robotId: string;
	statKey: "robotsKilled";
	/** headliner: the mission's boss or rarest giant. regular: the named
	 * robot it sends most. */
	tier: "headliner" | "regular";
	title: string;
}

/** Plain class names are not worth a bounty: "Destroy 20 Soldiers" says
 * nothing about the mission. */
const PLAIN_NAMES = new Set([
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"heavyweapons",
	"engineer",
	"medic",
	"sniper",
	"spy",
]);

/** The class that answers each robot class best, for the class bonus. */
const COUNTER_CLASS: Readonly<Record<string, string>> = {
	Demoman: "Pyro",
	Engineer: "Spy",
	Heavy: "Sniper",
	Medic: "Sniper",
	Pyro: "Soldier",
	Scout: "Heavy",
	Sniper: "Spy",
	Soldier: "Pyro",
	Spy: "Pyro",
};

const ENDS_IN_S = /[^s]s$/i;
const ENDS_IN_MAN = /man$/i;
const ENDS_IN_HISS = /(ss|sh|ch|x)$/i;
const ENDS_IN_Y = /[^aeiou]y$/i;

function plural(name: string, goal: number) {
	if (goal === 1 || ENDS_IN_S.test(name)) {
		return name;
	}
	if (ENDS_IN_MAN.test(name)) {
		return `${name.slice(0, -3)}men`;
	}
	if (ENDS_IN_HISS.test(name)) {
		return `${name}es`;
	}
	if (ENDS_IN_Y.test(name)) {
		return `${name.slice(0, -1)}ies`;
	}
	return `${name}s`;
}

/** "wave 3", "waves 2 and 6", "waves 1, 3 and 6". */
export function waveList(waves: readonly number[]): string {
	if (waves.length === 1) {
		return `wave ${waves[0]}`;
	}
	return `waves ${waves.slice(0, -1).join(", ")} and ${waves.at(-1)}`;
}

/** "a Giant Heavy" or "Captain Punch": one of many, or a name. */
function one(robot: MvmRobotDefinition): string {
	return robot.kind === "boss" && !robot.name.startsWith("Giant")
		? robot.name
		: `a ${robot.name}`;
}

function kills(
	robot: MvmRobotDefinition,
	sighting: MvmRobotSighting,
	tier: string
) {
	if (tier === "regular") {
		return Math.max(10, Math.min(30, Math.round(sighting.count / 10) * 5));
	}
	return robot.kind === "boss" ? 3 : 5;
}

function bounty(
	mission: MvmMissionDefinition,
	robot: MvmRobotDefinition,
	sighting: MvmRobotSighting,
	tier: "headliner" | "regular"
): MvmRobotBounty {
	const id = `mission-${mission.id.replaceAll("_", "-")}-robot-${robot.id}`;
	const need = kills(robot, sighting, tier);
	const points = Math.ceil(BOUNTY_POINTS / need);
	const verb = robot.kind === "boss" ? "Take down" : "Destroy";
	const filters = { robot: robotGameId(robot.name) };
	const many = plural(robot.name, 2);
	// A boss with a name of its own is one robot: "Take down Captain Punch
	// 3 times", not "3 Captain Punches".
	const named = robot.kind === "boss" && !robot.name.startsWith("Giant");
	const target = named ? robot.name : many;
	const title = named
		? `${verb} ${robot.name} ${need} times`
		: `${verb} ${need} ${plural(robot.name, need)}`;

	// Bonus 1: the class that counters it. Bonus 2: catch it on the first
	// wave it walks in on, when it comes on more than one; else help a Medic.
	const counter = COUNTER_CLASS[robot.className ?? ""] ?? "Soldier";
	const times = robot.kind === "boss" ? 1 : 3;
	const bonusPoints = Math.min(50, points * (tier === "regular" ? 3 : 2));
	const objectives: MvmBountyObjective[] = [
		{
			description: `Destroy ${times === 1 ? one(robot) : many} while playing ${counter}.`,
			event: ROBOT_DESTROYED_EVENT,
			filters: { ...filters, attacker_class: counter.toLowerCase() },
			id: `${id}-bonus-class`,
			points: bonusPoints,
			times,
			title: `As ${counter}`,
		},
	];
	const [firstWave] = sighting.waves;
	if (sighting.waves.length > 1 && firstWave !== undefined) {
		objectives.push({
			description: `Destroy ${times === 1 ? one(robot) : many} on wave ${firstWave}, the first it walks in on.`,
			event: ROBOT_DESTROYED_EVENT,
			filters: { ...filters, wave: String(firstWave) },
			id: `${id}-bonus-wave`,
			points: bonusPoints,
			times,
			title: `On wave ${firstWave}`,
		});
	} else if (counter !== "Medic") {
		objectives.push({
			description: `Help destroy ${times === 1 ? one(robot) : many} while playing Medic.`,
			event: ROBOT_DESTROYED_EVENT,
			filters: { ...filters, attacker_class: "medic" },
			id: `${id}-bonus-medic`,
			points: bonusPoints,
			times,
			title: "As Medic",
		});
	}

	let pay = 200;
	if (tier === "headliner") {
		pay = robot.kind === "boss" ? 500 : 300;
	}
	return {
		actorField: "all",
		actorType: "auto",
		amountField: "",
		cadence: "season",
		description: `${verb} ${target} in ${mission.name}: ${points} CP ${named ? "each time" : "each"}. ${
			robot.kind === "boss" ? "It walks" : "They walk"
		} in on ${waveList(sighting.waves)}.`,
		event: ROBOT_DESTROYED_EVENT,
		filters,
		goal: BOUNTY_POINTS,
		id,
		kills: need,
		mapId: mission.mapId,
		mission: mission.popfile,
		mode: "rift",
		objectives,
		points,
		progress: 0,
		reward: {
			badge: "",
			bonusXp: pay,
			cosmetic: "",
			title: `${robot.name} bounty`,
		},
		robotId: robot.id,
		statKey: "robotsKilled",
		tier,
		title,
	};
}

/** Up to two bounties a mission: its headliner (the toughest named giant or
 * boss) and its regular (the named robot it sends most). */
export const MVM_ROBOT_BOUNTIES: readonly MvmRobotBounty[] =
	MVM_MISSIONS.flatMap((mission) => {
		const robots = robotsOfMission(mission.id).filter(
			({ robot }) => robot.kind !== "support" && robot.kind !== "tank"
		);
		// A boss if the mission has one, else its rarest giant, so the same
		// Giant Heavy does not headline every mission.
		const [headliner] = robots
			.filter(({ robot }) => robot.kind === "boss" || robot.kind === "giant")
			.sort(
				(a, b) =>
					Number(b.robot.kind === "boss") - Number(a.robot.kind === "boss") ||
					a.robot.missions.length - b.robot.missions.length ||
					b.robot.health - a.robot.health
			);
		const [regular] = robots
			.filter(
				({ robot }) =>
					robot.kind === "robot" && !PLAIN_NAMES.has(robot.name.toLowerCase())
			)
			.sort((a, b) => b.sighting.count - a.sighting.count);
		return [
			...(headliner
				? [bounty(mission, headliner.robot, headliner.sighting, "headliner")]
				: []),
			...(regular && regular.sighting.count >= 10
				? [bounty(mission, regular.robot, regular.sighting, "regular")]
				: []),
		];
	});

export function bountiesOfMission(
	missionId: string
): readonly MvmRobotBounty[] {
	return MVM_ROBOT_BOUNTIES.filter((entry) => entry.mission === missionId);
}

/** Every bounty as contract rows, the bounty first and its bonus rows after
 * it with `parent` and `points`, ready for Engineering's contract list. */
export function bountyContractRows(entry: MvmRobotBounty) {
	const {
		objectives,
		kills: _kills,
		robotId: _robot,
		tier: _tier,
		...contract
	} = entry;
	return [
		contract,
		...objectives.map((objective) => ({
			actorField: entry.actorField,
			actorType: entry.actorType,
			amountField: "",
			cadence: entry.cadence,
			description: objective.description,
			event: objective.event,
			filters: objective.filters,
			goal: objective.times,
			id: objective.id,
			mapId: entry.mapId,
			mission: entry.mission,
			mode: entry.mode,
			parent: entry.id,
			points: objective.points,
			progress: 0,
			reward: { badge: "", bonusXp: 0, cosmetic: "", title: "" },
			statKey: entry.statKey,
			title: objective.title,
		})),
	];
}
