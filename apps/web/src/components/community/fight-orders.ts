// The fight's orders in short words and pictures: each order's title from
// what it counts, its picture (the map's photo for a mission, else a
// medal), which open order is the main one, and the orders already settled.
// The page (community-orders.tsx) and the details (fight-sheet.tsx) ask
// here. No markup, no requests.

import type {
	CommunityGoalState,
	CommunityObjectiveState,
	CommunityStat,
} from "@renown/game-data";
import { communityMissionName, MVM_MISSIONS } from "@renown/game-data";

import { mapPhoto } from "@/lib/site";

const MEDALS = "/assets/renown/medals";

/** A medal's picture by its name. */
export const medal = (name: string) => `${MEDALS}/${name}.webp`;

/** What each counter is, in a word or two. */
export const STAT_NAME: Record<CommunityStat, string> = {
	backstabs: "Backstabs",
	bombResets: "Bomb resets",
	bossDamage: "Boss damage",
	buildingsDestroyed: "Buildings",
	contractsCompleted: "Contracts",
	creditsCollected: "Credits",
	dutyPunches: "Daily duty",
	giantsKilled: "Giants",
	headshots: "Headshots",
	missionsCompleted: "Missions",
	revives: "Revives",
	robotsKilled: "Robots",
	sentryBustersDestroyed: "Sentry Busters",
	tanksDestroyed: "Tanks",
	wavesCleared: "Waves",
};

/** The medal that pictures each counter. */
const STAT_MEDAL: Record<CommunityStat, string> = {
	backstabs: "heavy-hitter",
	bombResets: "hatch-guardian",
	bossDamage: "boss-breaker",
	buildingsDestroyed: "heavy-hitter",
	contractsCompleted: "season-finisher",
	creditsCollected: "credit-runner",
	dutyPunches: "hold-the-line",
	giantsKilled: "giant-slayer",
	headshots: "heavy-hitter",
	missionsCompleted: "boss-breaker",
	revives: "field-medic",
	robotsKilled: "heavy-hitter",
	sentryBustersDestroyed: "buster-control",
	tanksDestroyed: "tank-buster",
	wavesCleared: "wave-sweep",
};

/** The medal picture of a counter. */
export function statMedal(stat: CommunityStat): string {
	return medal(STAT_MEDAL[stat]);
}

const STAT_ORDER: Partial<Record<CommunityStat, string>> = {
	bombResets: "Reset the bomb",
	creditsCollected: "Collect credits",
	dutyPunches: "Punch in for duty",
	giantsKilled: "Destroy giants",
	revives: "Revive teammates",
	robotsKilled: "Destroy robots",
	sentryBustersDestroyed: "Destroy Sentry Busters",
	tanksDestroyed: "Destroy Tanks",
};

/** An order's short title, from what it counts: "Clear Doe's Doom",
 * "Revive teammates", "Clear Expedition waves". */
export function orderTitle(
	order: Pick<CommunityObjectiveState, "missionId" | "scope" | "stat" | "title">
): string {
	if (order.stat === "missionsCompleted") {
		return order.missionId
			? `Clear ${communityMissionName(order.missionId)}`
			: "Clear missions";
	}
	if (order.stat === "wavesCleared") {
		return order.scope === "expeditions"
			? "Clear Expedition waves"
			: "Clear waves";
	}
	return STAT_ORDER[order.stat] ?? order.title;
}

/** The photo of the map a mission order is on, if the site has one. */
export function orderPhoto(
	order: Pick<CommunityObjectiveState, "missionId">
): string | undefined {
	const mission = order.missionId
		? MVM_MISSIONS.find((entry) => entry.id === order.missionId)
		: undefined;
	return mapPhoto(mission?.mapId);
}

/** This week's open orders: the main one (the order worth the most damage;
 * a bulletin only when nothing else is open), then the bulletins, then the
 * rest by damage. */
export function openOrders(state: Pick<CommunityGoalState, "objectives">): {
	main: CommunityObjectiveState | null;
	rest: CommunityObjectiveState[];
} {
	const open = state.objectives
		.filter((order) => order.status === "open")
		.toSorted((a, b) => b.damageOnDone - a.damageOnDone);
	const main = open.find((order) => order.kind === "order") ?? open[0] ?? null;
	const rest = open
		.filter((order) => order !== main)
		.toSorted(
			(a, b) =>
				(a.kind === "sabotage" ? 0 : 1) - (b.kind === "sabotage" ? 0 : 1) ||
				b.damageOnDone - a.damageOnDone
		);
	return { main, rest };
}

/** The orders already settled, this week's and earlier, newest first. */
export function pastOrders(
	state: Pick<CommunityGoalState, "objectives">
): CommunityObjectiveState[] {
	return state.objectives
		.filter(
			(order) =>
				order.status === "done" ||
				order.status === "missed" ||
				order.status === "void"
		)
		.toReversed();
}
