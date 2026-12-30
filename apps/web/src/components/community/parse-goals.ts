// The community goals' shape and the reading of the API's answer
// (use-community-goals.ts), with no browser code, so the server can read the
// same answer for the page's first HTML (goals-seed.tsx). A malformed goal
// never reaches the screen.

import type {
	CommunityGoalDefinition,
	CommunityGoalState,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";

/** Where the API answers every running goal. */
export const GOALS_PATH = "/api/renown/community-goals";

export interface CommunityTopMerc {
	damage: number;
	displayName: string;
	rank: number;
}

export interface CommunityMe {
	bySource: Readonly<Record<string, { count: number; damage: number }>>;
	damage: number;
	rank: number | null;
	/** The option the merc voted for this week. */
	vote: string | null;
}

export interface CommunityGoalEntry {
	contributors: number;
	definition: CommunityGoalDefinition;
	me: CommunityMe | null;
	/** The API said the signed-in account has no Steam, so `me` never comes. */
	needsSteam?: boolean;
	state: CommunityGoalState;
	top: readonly CommunityTopMerc[];
}

function finite(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function parseDefinition(value: unknown): CommunityGoalDefinition | null {
	if (!isRecord(value)) {
		return null;
	}
	const { boss } = value;
	const ok =
		typeof value.id === "string" &&
		typeof value.name === "string" &&
		(value.cadence === "season" || value.cadence === "weekly") &&
		finite(value.maxHp) &&
		value.maxHp > 0 &&
		typeof value.startsAt === "string" &&
		typeof value.endsAt === "string" &&
		Array.isArray(value.phases) &&
		value.phases.length > 0 &&
		Array.isArray(value.sources) &&
		Array.isArray(value.rewards) &&
		isRecord(value.objectives) &&
		isRecord(boss) &&
		typeof boss.name === "string" &&
		typeof boss.robotId === "string";
	return ok ? (value as unknown as CommunityGoalDefinition) : null;
}

function parseState(value: unknown): CommunityGoalState | null {
	if (!isRecord(value)) {
		return null;
	}
	const ok =
		finite(value.hp) &&
		finite(value.maxHp) &&
		value.maxHp > 0 &&
		typeof value.status === "string" &&
		typeof value.asOf === "string" &&
		finite(value.phase) &&
		Array.isArray(value.events) &&
		Array.isArray(value.objectives) &&
		isRecord(value.bySource);
	return ok ? (value as unknown as CommunityGoalState) : null;
}

function parseMe(value: unknown): CommunityMe | null {
	if (!(isRecord(value) && finite(value.damage))) {
		return null;
	}
	return {
		bySource: isRecord(value.bySource)
			? (value.bySource as CommunityMe["bySource"])
			: {},
		damage: Math.max(0, value.damage),
		rank: finite(value.rank) ? value.rank : null,
		vote: typeof value.vote === "string" ? value.vote : null,
	};
}

export function parseCommunityGoal(value: unknown): CommunityGoalEntry | null {
	if (!isRecord(value)) {
		return null;
	}
	const definition = parseDefinition(value.definition);
	const state = parseState(value.state);
	if (!(definition && state) || state.goalId !== definition.id) {
		return null;
	}
	const top = Array.isArray(value.top)
		? value.top.flatMap((entry): CommunityTopMerc[] =>
				isRecord(entry) &&
				typeof entry.displayName === "string" &&
				finite(entry.damage) &&
				finite(entry.rank)
					? [
							{
								damage: entry.damage,
								displayName: entry.displayName,
								rank: entry.rank,
							},
						]
					: []
			)
		: [];
	return {
		contributors: finite(value.contributors) ? value.contributors : 0,
		definition,
		me: parseMe(value.me),
		state,
		top,
	};
}

export function parseCommunityGoals(
	value: unknown
): CommunityGoalEntry[] | null {
	if (!(isRecord(value) && Array.isArray(value.goals))) {
		return null;
	}
	const needsSteam = value.needsSteam === true;
	return value.goals.flatMap((entry) => {
		const goal = parseCommunityGoal(entry);
		if (!goal || goal.definition.enabled === false) {
			return [];
		}
		return [needsSteam ? { ...goal, needsSteam } : goal];
	});
}

export type CommunityLoad = "loading" | "live" | "offline";
