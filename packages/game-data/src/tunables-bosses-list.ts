// The boss list Admin sees: every built-in rotation boss, Admin's own, and
// the listed goals (the Smissmas set), with whether each is on and edited.

import type {
	CommunityGoalCadence,
	CommunityGoalDefinition,
} from "./community-goals";
import { DEFAULT_COMMUNITY_GOALS } from "./community-goals-smissmas";
import {
	BOSS_CADENCES,
	builtInRoster,
	customAsRotation,
	isEnabled,
	rotationBossId,
	withListedBossOverrides,
} from "./tunables-bosses-roster";
import type { BossOverrides } from "./tunables-bosses-types";

export interface BossListing {
	cadence: CommunityGoalCadence;
	/** Admin changed it (an entry in `bosses`, or its own boss). */
	edited: boolean;
	enabled: boolean;
	/** Listed goals only: when it runs. */
	endsAt?: string;
	epithet: string;
	id: string;
	/** rotation: built-in roster. listed: a goal of the list (Smissmas).
	 * custom: Admin's own. */
	kind: "custom" | "listed" | "rotation";
	name: string;
	robotId: string;
	startsAt?: string;
	title: string;
}

/** Every boss Admin can edit, in roster order. */
export function listBosses(
	overrides: BossOverrides | null | undefined,
	listed: readonly CommunityGoalDefinition[] = DEFAULT_COMMUNITY_GOALS
): BossListing[] {
	const rows: BossListing[] = [];
	for (const cadence of BOSS_CADENCES) {
		for (const boss of builtInRoster(cadence)) {
			const id = rotationBossId(boss);
			rows.push({
				cadence,
				edited: overrides?.bosses?.[id] !== undefined,
				enabled: isEnabled(boss, overrides),
				epithet: boss.epithet,
				id,
				kind: "rotation",
				name: boss.name,
				robotId: boss.robotId,
				title: boss.title,
			});
		}
	}
	for (const custom of overrides?.custom ?? []) {
		rows.push({
			cadence: custom.cadence,
			edited: true,
			enabled: isEnabled(customAsRotation(custom), overrides),
			epithet: custom.epithet,
			id: custom.id,
			kind: "custom",
			name: custom.name,
			robotId: custom.robotId,
			title: custom.title,
		});
	}
	for (const goal of withListedBossOverrides(listed, overrides)) {
		rows.push({
			cadence: goal.cadence,
			edited: overrides?.bosses?.[goal.id] !== undefined,
			enabled: goal.enabled,
			endsAt: goal.endsAt,
			epithet: goal.boss.epithet,
			id: goal.id,
			kind: "listed",
			name: goal.boss.name,
			robotId: goal.boss.robotId,
			startsAt: goal.startsAt,
			title: goal.boss.title,
		});
	}
	return rows;
}
