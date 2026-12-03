// Applying Admin's patch to one boss fight. The id, cadence, dates and seed
// never change, so the patched fight is still the same fight.

import type { CommunityGoalDefinition } from "./community-goals";
import { BOSS_MECHANICS, type BossPatch } from "./tunables-bosses-types";

function editById<T extends { id: string }>(
	list: readonly T[],
	edits: Readonly<Record<string, Partial<T>>> | undefined
): readonly T[] {
	if (!edits) {
		return list;
	}
	return list.map((entry) =>
		edits[entry.id] ? { ...entry, ...edits[entry.id] } : entry
	);
}

/** The fight with Admin's edits. The id, cadence, dates and seed stay. */
export function applyBossPatch(
	goal: CommunityGoalDefinition,
	patch: BossPatch | undefined
): CommunityGoalDefinition {
	if (!patch) {
		return goal;
	}
	const out: Record<string, unknown> = { ...goal };
	if (patch.boss) {
		out.boss = { ...goal.boss, ...patch.boss };
	}
	if (patch.name !== undefined) {
		out.name = patch.name;
	}
	if (patch.hpMultiplier !== undefined) {
		out.maxHp = Math.max(1, Math.round(goal.maxHp * patch.hpMultiplier));
	}
	if (patch.maxHp !== undefined) {
		out.maxHp = patch.maxHp;
	}
	for (const key of ["regenPerHour", "regenName", "penaltyName"] as const) {
		if (patch[key] !== undefined) {
			out[key] = patch[key];
		}
	}
	let phases = patch.phases ?? goal.phases;
	if (patch.phaseEdits) {
		const edits = patch.phaseEdits;
		phases = phases.map((phase, index) => {
			const edit = edits[String(index + 1)];
			return edit ? { ...phase, ...edit } : phase;
		});
	}
	out.phases = phases;
	const objectives = { ...goal.objectives, ...patch.objectives };
	out.objectives = {
		perWeek: objectives.perWeek,
		pinned: editById(objectives.pinned, patch.orderEdits),
		pool: editById(objectives.pool, patch.orderEdits),
	};
	for (const key of BOSS_MECHANICS) {
		const value = patch[key];
		if (value === null) {
			delete out[key];
		} else if (value !== undefined) {
			out[key] = value;
		}
	}
	const sabotage = out.sabotage as CommunityGoalDefinition["sabotage"];
	if (sabotage && patch.orderEdits) {
		out.sabotage = {
			...sabotage,
			pool: editById(sabotage.pool, patch.orderEdits),
		};
	}
	out.rewards = editById(patch.rewards ?? goal.rewards, patch.rewardEdits);
	if (patch.contributorTiers) {
		out.contributorTiers = patch.contributorTiers;
	}
	let sources = patch.sources ?? goal.sources;
	if (patch.sourceWeights) {
		const weights = patch.sourceWeights;
		sources = sources.map((source) =>
			weights[source.id] === undefined
				? source
				: { ...source, weight: weights[source.id] as number }
		);
	}
	out.sources = sources;
	if (patch.voice) {
		out.voice = { ...goal.voice, ...patch.voice };
	}
	// What makes the fight the same fight never changes.
	out.id = goal.id;
	out.cadence = goal.cadence;
	out.startsAt = goal.startsAt;
	out.endsAt = goal.endsAt;
	out.seed = goal.seed;
	return out as unknown as CommunityGoalDefinition;
}
