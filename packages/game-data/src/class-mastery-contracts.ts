// Class mastery on the server side: the 45 contracts game servers track (and
// the 15 of the charged robot tiers, charge-mastery.ts), the rank a merc
// holds on each track, and the news of a new rank.
//
// The tracks themselves (classes, ranks, tasks, goals, XP, titles) are in
// class-mastery.ts, which is the same file in the site and server worktrees.
// This file only adds what a game server and the API need.
//
// How a rank is earned: all five contracts of a class count at the same time,
// and the rank is the number of them done in order from Rank I. Rank III with
// Rank II still open is Rank I until Rank II is done, then it is Rank III at
// once. A rank, once struck, is kept (see the API's mastery store).

import { CHARGE_MASTERY, MASTERY_TRACKS } from "./charge-mastery";
import {
	CLASS_MASTERY,
	type ClassMasteryProgress,
	type ClassMasterySnapshot,
	GRAND_MASTERY_TITLE,
	MASTERY_RANKS,
	type MasteryStepState,
	type MasteryTrackDefinition,
	type MasteryTrackId,
	masteryContractId,
	masteryTitle,
} from "./class-mastery";
import type { AdminContractDefinition } from "./contract-types";
import { MAX_SERVER_CONTRACTS } from "./workshop";

/** Who an event credits: the plugin's actor_field and actor_type. */
interface EventActor {
	field: string;
	type: "auto" | "index" | "userid";
}

/**
 * The merc each mastery event is about. "all" is every merc on the server;
 * the player_class filter then keeps the ones playing that class. Robot
 * events are raised by the plugin itself, which credits the killer and the
 * assisters and ignores these fields.
 */
export const MASTERY_EVENT_ACTORS: Readonly<Record<string, EventActor>> = {
	mvm_bomb_reset_by_player: { field: "player", type: "index" },
	mvm_kill_robot_delivering_bomb: { field: "player", type: "index" },
	mvm_mission_complete: { field: "all", type: "auto" },
	mvm_pickup_currency: { field: "player", type: "index" },
	mvm_sentrybuster_detonate: { field: "player", type: "index" },
	mvm_tank_destroyed_by_players: { field: "all", type: "auto" },
	object_destroyed: { field: "attacker", type: "userid" },
	player_builtobject: { field: "userid", type: "userid" },
	player_death: { field: "attacker", type: "userid" },
	player_healed: { field: "healer", type: "userid" },
	renown_robot_destroyed: { field: "all", type: "auto" },
	revive_player_complete: { field: "entindex", type: "index" },
};

const MASTERY_ID = /^class-mastery-([a-z]+)-([1-5])$/;

/** The class (or charged tier) and rank of a mastery contract id, or null for
 * any other id. */
export function parseMasteryContractId(
	id: string
): { classId: MasteryTrackId; rank: number } | null {
	const match = MASTERY_ID.exec(id);
	if (!match) {
		return null;
	}
	const classId = match[1] as MasteryTrackId;
	if (!MASTERY_TRACKS.some((entry) => entry.id === classId)) {
		return null;
	}
	return { classId, rank: Number(match[2]) };
}

/** One rank's contract as a row of the admin contract list. */
function masteryContractRow(
	definition: MasteryTrackDefinition,
	rank: number
): AdminContractDefinition {
	const step = definition.steps[rank - 1];
	const entry = MASTERY_RANKS[rank - 1];
	if (!(step && entry)) {
		throw new Error(`No rank ${rank} on ${definition.id}`);
	}
	const actor = MASTERY_EVENT_ACTORS[step.event];
	if (!actor) {
		throw new Error(`No actor for mastery event ${step.event}`);
	}
	const title = `${definition.label} mastery ${entry.numeral}`;
	return {
		actorField: actor.field,
		actorType: actor.type,
		// Empty, not missing: a missing amount field becomes the stat key on
		// the way to the game server, and an event without it counts 0.
		amountField: step.amountField ?? "",
		cadence: "season",
		description: step.task,
		displayName: `${title}: ${step.task}`,
		event: step.event,
		filters: step.filters,
		goal: step.goal,
		id: masteryContractId(definition.id, rank),
		map: "any",
		mapId: "any",
		mission: "any",
		mode: "any",
		progress: 0,
		reward: {
			badge: "",
			bonusXp: entry.xp,
			cosmetic: "",
			title: masteryTitle(definition, rank) ?? "",
		},
		statKey: "kills",
		target: step.goal,
		title,
	};
}

function masteryContractRows(
	tracks: readonly MasteryTrackDefinition[]
): AdminContractDefinition[] {
	return tracks.flatMap((definition) =>
		MASTERY_RANKS.map((_, index) => masteryContractRow(definition, index + 1))
	);
}

/** All 45 class mastery contracts, class by class, Rank I to V. */
export const CLASS_MASTERY_CONTRACTS: readonly AdminContractDefinition[] =
	masteryContractRows(CLASS_MASTERY);

/** The 15 charged robot mastery contracts, tier by tier, Rank I to V. */
export const CHARGE_MASTERY_CONTRACTS: readonly AdminContractDefinition[] =
	masteryContractRows(CHARGE_MASTERY);

/**
 * The contract list a game server tracks: the configured list plus every
 * class mastery contract it does not have yet. A mastery contract the list already
 * has is kept as it is, so an admin can tune one. When the total would pass
 * what a game server can track, the end of the configured list gives way,
 * which is where Workshop contracts sit. Safe to run on its own result.
 *
 * Only game servers and the sync check get this list. The portal's contract
 * lists stay as configured; the site shows mastery on its own board.
 */
export function withClassMasteryContracts<Contract extends { id?: string }>(
	contracts: readonly Contract[]
): readonly (Contract | AdminContractDefinition)[] {
	const known = new Set(contracts.map((contract) => contract.id));
	const extra = CLASS_MASTERY_CONTRACTS.filter(
		(contract) => !known.has(contract.id)
	);
	if (extra.length === 0) {
		return contracts;
	}
	const room = Math.max(0, MAX_SERVER_CONTRACTS - extra.length);
	return [...contracts.slice(0, room), ...extra];
}

/** A merc's best progress on one contract, across every game server. */
export interface MasteryContractState {
	completed: boolean;
	progress: number;
}

/**
 * Each rank of a track as it stands: from `steps` when the answer has them,
 * else from the older shape (ranks done from Rank I, progress on the next).
 */
export function masteryStepsOf(
	definition: MasteryTrackDefinition,
	standing: ClassMasteryProgress | null | undefined
): MasteryStepState[] {
	return definition.steps.map((step, index) => {
		const kept = standing?.steps?.[index];
		if (kept) {
			return {
				done: kept.done,
				progress: kept.done
					? step.goal
					: Math.max(0, Math.min(step.goal, Math.floor(kept.progress))),
			};
		}
		const rank = standing?.rank ?? 0;
		if (index < rank) {
			return { done: true, progress: step.goal };
		}
		const progress =
			index === rank ? Math.min(step.goal, standing?.progress ?? 0) : 0;
		return { done: false, progress: Math.max(0, progress) };
	});
}

/** A class's standing from the state of each of its ranks. */
export function masteryProgressOf(
	steps: readonly MasteryStepState[]
): ClassMasteryProgress {
	const next = steps.find((step) => !step.done);
	return {
		progress: next?.progress ?? 0,
		rank: steps.filter((step) => step.done).length,
		steps,
	};
}

/**
 * Where a merc stands on each track, from their contract progress: a rank is
 * done once its contract is. Game servers count a rank only once the ranks
 * below it are done, but a merc who did one early under the old rules keeps
 * it. Tracks with nothing done and no progress are left out.
 */
export function classMasterySnapshot(
	contracts: ReadonlyMap<string, MasteryContractState>
): ClassMasterySnapshot {
	const snapshot: Partial<Record<MasteryTrackId, ClassMasteryProgress>> = {};
	for (const definition of MASTERY_TRACKS) {
		const steps = definition.steps.map((step, index): MasteryStepState => {
			const state = contracts.get(masteryContractId(definition.id, index + 1));
			if (state?.completed) {
				return { done: true, progress: step.goal };
			}
			return {
				done: false,
				progress: Math.max(
					0,
					Math.min(step.goal, Math.floor(state?.progress ?? 0))
				),
			};
		});
		if (steps.some((step) => step.done || step.progress > 0)) {
			snapshot[definition.id] = masteryProgressOf(steps);
		}
	}
	return snapshot;
}

/** Ranks are keyed class:rank; "grand:1" is the Grand Mercenary title. */
export const GRAND_MASTERY_KEY = "grand:1";

export function masteryRankKey(classId: string, rank: number): string {
	return `${classId}:${rank}`;
}

/**
 * The rank of a class a merc works on: the lowest one not in `held`, or 0
 * once all five are. Ranks go in order, so only this one counts.
 */
export function masteryNextRank(
	classId: string,
	held: ReadonlySet<string>
): number {
	for (let rank = 1; rank <= MASTERY_RANKS.length; rank += 1) {
		if (!held.has(masteryRankKey(classId, rank))) {
			return rank;
		}
	}
	return 0;
}

/**
 * The ranks to strike now, given the ranks already `held`: for each class and
 * charged tier, its next rank when that rank's contract is done. At most one
 * rank per track, so two ranks of a class never come at once; a contract done
 * above the next rank waits until the ranks below it are held. Grand
 * Mercenary comes on the call after the ninth class's Rank V.
 */
export function masteryRanksDue(
	snapshot: ClassMasterySnapshot,
	held: ReadonlySet<string>
): string[] {
	const due: string[] = [];
	for (const definition of MASTERY_TRACKS) {
		const next = masteryNextRank(definition.id, held);
		if (next === 0) {
			continue;
		}
		const steps = masteryStepsOf(definition, snapshot[definition.id]);
		if (steps[next - 1]?.done) {
			due.push(masteryRankKey(definition.id, next));
		}
	}
	const classesLeft = CLASS_MASTERY.some(
		(definition) => masteryNextRank(definition.id, held) !== 0
	);
	if (!(classesLeft || held.has(GRAND_MASTERY_KEY))) {
		due.push(GRAND_MASTERY_KEY);
	}
	return due;
}

/**
 * The index of the rank that counts now: the lowest one not done, or -1 when
 * all are. A rank above it that is not done is locked.
 */
export function masteryOpenIndex(steps: readonly MasteryStepState[]): number {
	return steps.findIndex((step) => !step.done);
}

/** What a game server is told about a new rank, so it can pay and announce. */
export interface MasteryStrike {
	/** "pyro", a charged tier ("chaos"), or "grand" for Grand Mercenary. */
	classId: string;
	/** "Pyro mastery V", or "Grand Mercenary". */
	name: string;
	rank: number;
	/** The title it gives: "Pyro Master". */
	title: string;
	xp: number;
}

/** Most new ranks one sync answer carries; the rest come with the next. */
export const MASTERY_NEWS_MAX = 8;

export function masteryStrike(key: string): MasteryStrike | null {
	if (key === GRAND_MASTERY_KEY) {
		return {
			classId: "grand",
			name: GRAND_MASTERY_TITLE,
			rank: 1,
			title: GRAND_MASTERY_TITLE,
			xp: 0,
		};
	}
	const [classId, rankText] = key.split(":");
	const rank = Number(rankText);
	const definition = MASTERY_TRACKS.find((entry) => entry.id === classId);
	const entry = MASTERY_RANKS[rank - 1];
	if (!(definition && entry)) {
		return null;
	}
	return {
		classId: definition.id,
		name: `${definition.label} mastery ${entry.numeral}`,
		rank,
		title: masteryTitle(definition, rank) ?? "",
		xp: entry.xp,
	};
}

/** The titles a set of held ranks gives, best rank per track, then Grand. */
export function masteryTitles(keys: Iterable<string>): string[] {
	const best = new Map<string, number>();
	let grand = false;
	for (const key of keys) {
		if (key === GRAND_MASTERY_KEY) {
			grand = true;
			continue;
		}
		const strike = masteryStrike(key);
		if (strike && strike.rank > (best.get(strike.classId) ?? 0)) {
			best.set(strike.classId, strike.rank);
		}
	}
	const titles: string[] = [];
	for (const definition of MASTERY_TRACKS) {
		const rank = best.get(definition.id);
		if (rank) {
			titles.push(masteryTitle(definition, rank) ?? "");
		}
	}
	if (grand) {
		titles.push(GRAND_MASTERY_TITLE);
	}
	return titles.filter((title) => title !== "");
}
