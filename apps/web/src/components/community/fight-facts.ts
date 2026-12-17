// The community fight's facts for the page (goal-view.tsx): which sections
// show and in what order, the open orders and their short titles and
// pictures, a stat's name and medal, and a phase's rules in a line. Every
// value comes from the goal's definition and the API's state. No markup.

import type {
	CommunityGoalDefinition,
	CommunityGoalState,
	CommunityObjectiveState,
	CommunityPhase,
	CommunityStat,
} from "@renown/game-data";
import { communityMissionName, MVM_MISSIONS } from "@renown/game-data";

import { sentenceCase } from "@/lib/sentence-case";

import { fmt, times } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

type Mission = (typeof MVM_MISSIONS)[number];

/** A medal picture from /assets/renown/medals. */
export const medal = (name: string) => `/assets/renown/medals/${name}.webp`;

/** Each stat as the page names it: a short name, its medal and what a merc
 * did, for a damage row ("4,432 destroyed"). */
export const STAT_ART: Record<
	CommunityStat,
	{ medal: string; name: string; verb: string }
> = {
	backstabs: { medal: "backstab-bulletin", name: "Backstabs", verb: "landed" },
	bombResets: { medal: "hatch-guardian", name: "Bomb resets", verb: "reset" },
	bossDamage: { medal: "heavy-hitter", name: "Boss damage", verb: "dealt" },
	buildingsDestroyed: {
		medal: "engineer-shift",
		name: "Buildings",
		verb: "destroyed",
	},
	contractsCompleted: {
		medal: "team-player",
		name: "Contracts",
		verb: "completed",
	},
	creditsCollected: {
		medal: "credit-runner",
		name: "Credits",
		verb: "collected",
	},
	dutyPunches: {
		medal: "hold-the-line",
		name: "Daily duty",
		verb: "punched in",
	},
	giantsKilled: { medal: "heavy-hitter", name: "Giants", verb: "destroyed" },
	headshots: { medal: "clean-sightlines", name: "Headshots", verb: "landed" },
	missionsCompleted: {
		medal: "boss-breaker",
		name: "Missions",
		verb: "cleared",
	},
	revives: { medal: "field-medic", name: "Revives", verb: "revived" },
	robotsKilled: { medal: "giant-slayer", name: "Robots", verb: "destroyed" },
	sentryBustersDestroyed: {
		medal: "buster-control",
		name: "Sentry Busters",
		verb: "stopped",
	},
	tanksDestroyed: { medal: "tank-buster", name: "Tanks", verb: "destroyed" },
	wavesCleared: { medal: "wave-sweep", name: "Waves", verb: "cleared" },
};

/** An order's short title, by its stat: "Clear Mech Mutilation". */
const ORDER_TITLE: Record<CommunityStat, string> = {
	backstabs: "Land backstabs",
	bombResets: "Reset the bomb",
	bossDamage: "Deal boss damage",
	buildingsDestroyed: "Destroy buildings",
	contractsCompleted: "Complete contracts",
	creditsCollected: "Collect credits",
	dutyPunches: "Punch in for duty",
	giantsKilled: "Destroy giants",
	headshots: "Land headshots",
	missionsCompleted: "Clear missions",
	revives: "Revive teammates",
	robotsKilled: "Destroy robots",
	sentryBustersDestroyed: "Destroy Sentry Busters",
	tanksDestroyed: "Destroy Tanks",
	wavesCleared: "Clear waves",
};

export const EXPEDITIONS = "expeditions";

/** The mission an order is about, if it names one. */
export function orderMission(
	order: Pick<CommunityObjectiveState, "missionId" | "scope">
): Mission | null {
	const id = order.missionId ?? order.scope;
	if (!id || id === EXPEDITIONS) {
		return null;
	}
	return MVM_MISSIONS.find((mission) => mission.id === id) ?? null;
}

/** An order's short title, from its stat and where it counts. */
export function orderTitle(
	order: Pick<CommunityObjectiveState, "missionId" | "scope" | "stat">
): string {
	const id = order.missionId ?? order.scope;
	if (order.stat === "missionsCompleted" && id && id !== EXPEDITIONS) {
		return `Clear ${communityMissionName(id)}`;
	}
	if (order.stat === "wavesCleared" && order.scope === EXPEDITIONS) {
		return "Clear Expedition waves";
	}
	return ORDER_TITLE[order.stat];
}

/** The fight ran out: the boss went down or got away. */
export function fightOver(state: Pick<CommunityGoalState, "status">) {
	return state.status === "defeated" || state.status === "escaped";
}

/** The fight runs now: hits count and orders are open. */
export function fightLive(entry: CommunityGoalEntry, now: number) {
	return (
		entry.state.status === "active" &&
		now >= Date.parse(entry.definition.startsAt) &&
		now < Date.parse(entry.definition.endsAt)
	);
}

/** The orders open now: the main one (the first plain order due), then
 * sabotage, then the rest by due date. Empty once the fight is over. */
export function openOrders(
	entry: CommunityGoalEntry,
	now: number
): CommunityObjectiveState[] {
	if (!fightLive(entry, now)) {
		return [];
	}
	const due = (order: CommunityObjectiveState) => Date.parse(order.dueAt);
	const open = entry.state.objectives
		.filter((order) => order.status === "open")
		.toSorted((a, b) => due(a) - due(b));
	const main = open.find((order) => order.kind === "order");
	const rest = open.filter((order) => order !== main);
	return [
		...(main ? [main] : []),
		...rest.filter((order) => order.kind === "sabotage"),
		...rest.filter((order) => order.kind !== "sabotage"),
	];
}

/** The weekly vote takes votes now, with sides to pick. */
export function voteOpen(entry: CommunityGoalEntry, now: number) {
	const ballot = entry.state.ballot;
	return (
		ballot !== null &&
		ballot.open &&
		ballot.options.length > 1 &&
		now < Date.parse(ballot.closesAt) &&
		fightLive(entry, now)
	);
}

export type FightSection =
	| "more"
	| "orders"
	| "rewards"
	| "stage"
	| "vote"
	| "you";

/** The page's sections, top to bottom: the fight, what to do now, you, the
 * rewards, the vote (only while it is open), and the details. */
export function fightSections(
	entry: CommunityGoalEntry,
	now: number
): FightSection[] {
	const sections: FightSection[] = ["stage"];
	if (openOrders(entry, now).length > 0) {
		sections.push("orders");
	}
	sections.push("you", "rewards");
	if (voteOpen(entry, now)) {
		sections.push("vote");
	}
	sections.push("more");
	return sections;
}

/** A name as words, so a hyphenated word never splits across lines; `long`
 * when one word is long enough to need the smaller size. */
export function nameWords(name: string) {
	const words = name.split(" ").filter(Boolean);
	return { long: words.some((word) => word.length > 9), words };
}

/** "1st", "2nd", "3rd", "4th", "11th", "22nd". */
export function ordinal(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	const suffix = ["th", "st", "nd", "rd"][value % 10] ?? "th";
	return `${value}${suffix}`;
}

/** A damage source's or a weak point's name: "Giants", "Pyro". */
export function sourceName(
	definition: CommunityGoalDefinition,
	id: string
): string {
	if (id.startsWith("class:")) {
		return sentenceCase(id.slice(6));
	}
	const source = definition.sources.find((item) => item.id === id);
	if (!source) {
		return sentenceCase(id);
	}
	if (source.id === "featured") {
		return sentenceCase(source.unit[1]);
	}
	return STAT_ART[source.stat].name;
}

/** "a, b and c". */
export function andList(items: readonly string[]): string {
	if (items.length < 2) {
		return items.join("");
	}
	return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** A phase's rules in a line: its plates, repairs, weak points, escort and
 * Last Stand. A phase without rules keeps its own line. */
export function phaseRules(
	definition: CommunityGoalDefinition,
	phase: CommunityPhase
): string {
	const parts: string[] = [];
	if (phase.plates) {
		const who = andList(
			phase.plates.sources.map((id) => sourceName(definition, id))
		);
		parts.push(`Break ${fmt(phase.plates.hp)} of plates. ${who} do it.`);
	}
	if (phase.regenMultiplier !== 1) {
		parts.push(`Repairs ${times(phase.regenMultiplier)}.`);
	}
	for (const [id, multiplier] of Object.entries(phase.weakPoints ?? {})) {
		parts.push(`${sourceName(definition, id)} hit ${times(multiplier)}.`);
	}
	if (phase.escort) {
		parts.push(
			`${phase.escort.name} repairs +${fmt(phase.escort.healPerHour)} an hour.`
		);
	}
	if (phase.lastStand) {
		const stand = phase.lastStand;
		const when = stand.finalHours ? ` in the last ${stand.finalHours}h` : "";
		parts.push(
			`${stand.name}: ${STAT_ART[stand.stat].name} hit +${fmt(stand.bonus)}${when}.`
		);
	}
	return parts.length > 0 ? parts.join(" ") : phase.line;
}
