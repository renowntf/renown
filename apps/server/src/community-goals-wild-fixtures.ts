import { expect } from "bun:test";
import {
	type CommunityGoalDefinition,
	type CommunityGoalState,
	rotationWeeklyGoal,
	type TfClassId,
} from "@renown/game-data";

import {
	database,
	MISSION,
	request,
	setSession,
	syncToken,
	WEDNESDAY,
} from "./community-goals-routes-harness";
import { startingXp } from "./test-helpers/sync-payload";

// The wild week of the community goal tests (community-goals-wild-routes): a
// weekly goal with every optional mechanic, its syncs and Admin's config.
// Example data only: the mercs, goal and dates are made up.

export const { communityGoalListSchema } = await import(
	"./community-goal-schema"
);

export const merc = {
	id: "wild-merc-1",
	name: "Example Merc",
	steamId: "76561198000045001",
};
export const other = {
	id: "wild-merc-2",
	name: "Example Other",
	steamId: "76561198000045002",
};

export const SECRET_SEED = "wild-week-secret-seed";

/** A weekly goal with every optional mechanic, for the week of 9 March 2027. */
export function wildGoal(): CommunityGoalDefinition {
	const week = rotationWeeklyGoal(WEDNESDAY);
	const voice = (line: string) => [{ by: "The Administrator", line }];
	return {
		boss: week.boss,
		cadence: "weekly",
		classResistance: { classes: ["pyro", "spy"], multiplier: 0.5 },
		classWeakPoint: { classes: ["scout", "soldier"], multiplier: 1.5 },
		components: {
			pool: [
				{
					bonus: 500,
					goal: 10,
					id: "left-arm",
					name: "Left arm",
					stat: "robotsKilled",
				},
				{
					bonus: 800,
					goal: 3,
					id: "core",
					name: "Core",
					stat: "tanksDestroyed",
				},
			],
		},
		counterattack: {
			heal: 1000,
			minDamage: 500,
			name: "Gray Mann strikes back",
		},
		critHours: { hours: 2, multiplier: 2, perWeek: 2 },
		enabled: true,
		endsAt: week.endsAt,
		id: "wild-week",
		killstreak: {
			announceEvery: 3,
			max: 0.5,
			min: 10,
			stat: "robotsKilled",
			step: 0.05,
		},
		maxHp: 1_000_000,
		name: "Wild week",
		objectives: {
			perWeek: 0,
			pinned: [
				{
					damageOnDone: 1000,
					dueAfterHours: 96,
					goal: 50,
					healOnMiss: 2000,
					id: "pull-the-plug",
					stat: "missionsCompleted",
					title: "Clear {goal} missions",
				},
			],
			pool: [],
		},
		phases: [
			{
				armor: 1,
				at: 1,
				escort: {
					bonus: 2000,
					healPerHour: 100,
					hp: 5000,
					name: "Medic Bot Squad",
					sources: ["robots"],
				},
				line: "It rolls in with Medics.",
				name: "Rolling",
				regenMultiplier: 1,
				voice: { by: "Gray Mann", line: "Meet my escort." },
			},
			{
				armor: 0.8,
				at: 0.5,
				line: "It digs in.",
				name: "Dug in",
				regenMultiplier: 1.5,
			},
		],
		regenName: "Repair crew",
		regenPerHour: 100,
		rewards: [
			{
				description: "For taking part.",
				id: "weekly-xp",
				kind: "xp",
				name: "Taking part",
				when: "always",
				who: "everyone",
				xp: 500,
			},
		],
		sabotage: {
			chance: 1,
			pool: [
				{
					bulletin: "Mann Co. cut the power. Clear {goal} waves.",
					damageOnDone: 500,
					dueAfterHours: 120,
					goal: 20,
					healOnMiss: 1000,
					id: "power-cut",
					opensAfterHours: 72,
					regenMultiplier: 3,
					stat: "wavesCleared",
					title: "Clear {goal} waves",
				},
			],
		},
		secondWind: {
			below: 0.1,
			healTo: 0.3,
			name: "Second Wind",
			orderId: "pull-the-plug",
		},
		seed: SECRET_SEED,
		sources: [
			{
				id: "robots",
				label: "Robots destroyed",
				stat: "robotsKilled",
				unit: ["robot", "robots"],
				verb: "destroyed",
				weight: 10,
			},
			{
				id: "missions",
				label: "Missions cleared",
				stat: "missionsCompleted",
				unit: ["mission", "missions"],
				verb: "cleared",
				weight: 1000,
			},
		],
		startsAt: week.startsAt,
		uber: {
			class: "medic",
			goal: 5,
			hours: 3,
			label: "Revive 5 teammates as Medic",
			name: "ÜberCharge",
			perWeek: 1,
			stat: "revives",
		},
		voice: {
			"component-broken": voice("A part is off."),
			counterattack: voice("Quiet day."),
			"crit-hours": voice("Crits!"),
			escort: voice("Medics inbound."),
			"escort-down": voice("Medics down."),
			killstreak: voice("On a streak."),
			"killstreak-ended": voice("Streak over."),
			"second-wind": voice("It got back up."),
			"second-wind-stopped": voice("Plug pulled."),
			uber: voice("It is Ubered."),
			"uber-faded": voice("The Uber faded."),
			"uber-popped": voice("Uber popped."),
		},
	};
}

/** A copy as JSON carries it, the way Admin sends it and Mongo keeps it. */
export function asJson<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

export interface SyncOptions {
	playerClass: TfClassId;
	sequence: number;
	serverId?: string;
	stats: Record<string, number>;
	steamId: string;
}

/** A sync as a game server sends it, mid-run on wave 1. */
export async function sync(options: SyncOptions): Promise<void> {
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			playerClass: options.playerClass,
			run: {
				completed: false,
				ducksEarned: 0,
				durationSeconds: 600,
				missionId: MISSION,
				runId: `wild-run-${options.steamId}`,
				stars: 0,
				wave: 1,
				waveStars: [3],
			},
			sequence: options.sequence,
			serverId: options.serverId ?? "teufort-01",
			stats: options.stats,
			steamId: options.steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as { error?: string };
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
}

export interface Entry {
	definition: CommunityGoalDefinition;
	state: CommunityGoalState;
}

export async function weekly(): Promise<{ entry: Entry; text: string }> {
	const response = await request("/api/renown/community-goals");
	expect(response.status).toBe(200);
	const text = await response.text();
	const body = JSON.parse(text) as { goals: Entry[] };
	const entry = body.goals.find((goal) => goal.definition.cadence === "weekly");
	if (!entry) {
		throw new Error("no weekly goal");
	}
	return { entry, text };
}

/** Admin's config with these goals, as it is kept. */
export function useGoals(goals: CommunityGoalDefinition[]) {
	database.seed("renown_game_config", [
		{ _id: "current", communityGoals: asJson(goals) },
	]);
}

export async function postGoals(goals: unknown[]): Promise<Response> {
	setSession({ user: { ...merc, role: "admin" } });
	const response = await request("/api/renown/admin/config", {
		body: JSON.stringify({ communityGoals: goals, version: null }),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	setSession(null);
	return response;
}
