"use client";

// Community goals (game-data community-goals.ts) from the API:
//   GET  /api/renown/community-goals              every running goal: its
//        definition, the fight as it stands, the top mercs, and the signed-in
//        merc's own damage and vote
//   POST /api/renown/community-goals/:id/vote     { optionId } for this week
// The API runs computeCommunityGoal; the site only shows the answer, and
// ticks the repairs between answers (communityHpAt). A malformed goal never
// reaches the screen. With no API answer the page shows the defaults at full
// health and says the live numbers are not in; an ask that hangs counts as no
// answer once its time is up (ask-community-goals.ts).

import { env } from "@renown/env/web";
import type {
	CommunityGoalDefinition,
	CommunityGoalState,
} from "@renown/game-data";
import {
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
} from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { isRecord } from "@/lib/api-read";

import { loadAfter, pollCommunityGoals } from "./ask-community-goals";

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
	state: CommunityGoalState;
	top: readonly CommunityTopMerc[];
}

const PATH = "/api/renown/community-goals";
const REFRESH_MS = 60_000;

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
	return value.goals.flatMap((entry) => {
		const goal = parseCommunityGoal(entry);
		return goal && goal.definition.enabled !== false ? [goal] : [];
	});
}

/** The defaults, at full health, for when the API has no answer. Outside
 * them the rotation's bosses, the same ones the API runs. */
export function offlineCommunityGoals(now: number): CommunityGoalEntry[] {
	const { season, weekly } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, now);
	return [season, weekly].flatMap((definition) =>
		definition
			? [
					{
						contributors: 0,
						definition,
						me: null,
						// No tallies: the boss as it would stand untouched.
						state: computeCommunityGoal(
							definition,
							[],
							Math.min(now, Date.parse(definition.startsAt) - 1)
						),
						top: [],
					},
				]
			: []
	);
}

export type CommunityLoad = "loading" | "live" | "offline";

export function useCommunityGoals(): {
	goals: CommunityGoalEntry[];
	load: CommunityLoad;
	vote: (goalId: string, optionId: string) => Promise<boolean>;
} {
	const [goals, setGoals] = useState<CommunityGoalEntry[]>([]);
	const [load, setLoad] = useState<CommunityLoad>("loading");

	// Asks now and every minute while the tab shows; stops when the page goes.
	useEffect(
		() =>
			pollCommunityGoals({
				everyMs: REFRESH_MS,
				fetcher: (url, init) => fetch(url, init),
				onAnswer: (parsed) => {
					if (parsed) {
						setGoals(parsed);
					}
					setLoad((before) => loadAfter(before, parsed !== null));
				},
				parse: parseCommunityGoals,
				skip: () => document.hidden,
				url: new URL(PATH, env.NEXT_PUBLIC_SERVER_URL),
			}),
		[]
	);

	const vote = useCallback(async (goalId: string, optionId: string) => {
		try {
			const response = await fetch(
				new URL(
					`${PATH}/${encodeURIComponent(goalId)}/vote`,
					env.NEXT_PUBLIC_SERVER_URL
				),
				{
					body: JSON.stringify({ optionId }),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			const next = response.ok
				? parseCommunityGoal(await response.json())
				: null;
			if (next) {
				setGoals((before) =>
					before.map((entry) => (entry.definition.id === goalId ? next : entry))
				);
			}
			return next !== null;
		} catch {
			return false;
		}
	}, []);

	return { goals, load, vote };
}
