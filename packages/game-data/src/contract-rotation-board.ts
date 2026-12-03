// Contract ids, the contracts they build and the boards of a period. Every
// pick is a random number seeded with a text (lib/seeded.ts), so the same
// day or week gives the same board everywhere.

import {
	CONTRACT_ROTATION_DAILY_COUNT,
	CONTRACT_ROTATION_DAILY_SCRAP,
	CONTRACT_ROTATION_WEEKLY_MAX,
	CONTRACT_ROTATION_WEEKLY_MIN,
	CONTRACT_ROTATION_WEEKLY_RESET_DAY,
	CONTRACT_ROTATION_WEEKLY_SCRAP,
	type ContractRotationEntry,
	type ContractRotationKind,
	type ContractRotationTemplate,
} from "./contract-rotation";
import {
	CONTRACT_ROTATION_DAILY_POOL,
	CONTRACT_ROTATION_MAP_IDS,
	CONTRACT_ROTATION_MISSIONS,
	CONTRACT_ROTATION_WEEKLY_POOL,
	rotationMapLabel,
} from "./contract-rotation-pools";
import { isoDay } from "./lib/calendar";
import { groupThousands } from "./lib/numbers";
import { chooseWith, seededRandom, shuffleWith } from "./lib/seeded";

function poolOf(
	kind: ContractRotationKind
): readonly ContractRotationTemplate[] {
	return kind === "daily"
		? CONTRACT_ROTATION_DAILY_POOL
		: CONTRACT_ROTATION_WEEKLY_POOL;
}

const ID_PATTERN =
	/^(daily|weekly)-(\d{4}-\d{2}-\d{2})(?:-r([1-9]\d{0,2}))?-([a-z]+)$/;

/** The parts of a contract id, or null when it is not one. */
export function parseRotationContractId(id: string): {
	kind: ContractRotationKind;
	periodKey: string;
	reroll: number;
	templateKey: string;
} | null {
	const match = ID_PATTERN.exec(id);
	if (!match) {
		return null;
	}
	const kind = match[1] as ContractRotationKind;
	const periodKey = match[2] ?? "";
	const start = Date.parse(`${periodKey}T00:00:00.000Z`);
	if (Number.isNaN(start) || isoDay(start) !== periodKey) {
		return null;
	}
	if (
		kind === "weekly" &&
		new Date(start).getUTCDay() !== CONTRACT_ROTATION_WEEKLY_RESET_DAY
	) {
		return null;
	}
	return {
		kind,
		periodKey,
		reroll: match[3] ? Number.parseInt(match[3], 10) : 0,
		templateKey: match[4] ?? "",
	};
}

function contractId(
	kind: ContractRotationKind,
	periodKey: string,
	templateKey: string,
	reroll = 0
): string {
	return reroll > 0
		? `${kind}-${periodKey}-r${reroll}-${templateKey}`
		: `${kind}-${periodKey}-${templateKey}`;
}

/** Builds a contract from its id alone, or null for an id that is not one. */
export function rotationContract(id: string): ContractRotationEntry | null {
	const parts = parseRotationContractId(id);
	if (!parts) {
		return null;
	}
	const template = poolOf(parts.kind).find(
		(entry) => entry.key === parts.templateKey
	);
	if (!template) {
		return null;
	}
	const random = seededRandom(`renown-contract-${id}`);
	let goal = chooseWith(random, template.goals);
	let mapId: string | null = null;
	let missionId: string | null = null;
	let title = template.title;
	let place = "";
	if (template.scope === "mission") {
		const mission = chooseWith(random, CONTRACT_ROTATION_MISSIONS);
		missionId = mission.id;
		mapId = mission.mapId;
		place = mission.name;
		if (template.statKey === "wavesCleared") {
			// Never more waves than the mission has.
			goal = Math.min(goal, mission.waves);
		}
		if (template.key === "operation") {
			title = `Operation ${mission.name}`;
		}
	} else if (template.scope === "map") {
		mapId = chooseWith(random, CONTRACT_ROTATION_MAP_IDS);
		place = rotationMapLabel(mapId);
	}
	return {
		description: template.describe(groupThousands(goal), place),
		goal,
		id,
		kind: parts.kind,
		mapId,
		missionId,
		periodKey: parts.periodKey,
		reward: {
			metalScrap:
				parts.kind === "daily"
					? CONTRACT_ROTATION_DAILY_SCRAP
					: CONTRACT_ROTATION_WEEKLY_SCRAP,
			xp: template.xp,
		},
		scope: template.scope,
		statKey: template.statKey,
		templateKey: template.key,
		title,
	};
}

/** The day's three orders, before any reroll. */
export function dailyOrderIds(dayKey: string): string[] {
	const random = seededRandom(`renown-daily-${dayKey}`);
	return shuffleWith(random, CONTRACT_ROTATION_DAILY_POOL)
		.slice(0, CONTRACT_ROTATION_DAILY_COUNT)
		.map((template) => contractId("daily", dayKey, template.key));
}

/** The week's five to seven operations, before any reroll. */
export function weeklyOperationIds(weekKey: string): string[] {
	const random = seededRandom(`renown-weekly-${weekKey}`);
	const spread =
		CONTRACT_ROTATION_WEEKLY_MAX - CONTRACT_ROTATION_WEEKLY_MIN + 1;
	const count = CONTRACT_ROTATION_WEEKLY_MIN + Math.floor(random() * spread);
	return shuffleWith(random, CONTRACT_ROTATION_WEEKLY_POOL)
		.slice(0, count)
		.map((template) => contractId("weekly", weekKey, template.key));
}

/** The board a period starts with. */
export function rotationBoard(
	kind: ContractRotationKind,
	periodKey: string
): string[] {
	return kind === "daily"
		? dailyOrderIds(periodKey)
		: weeklyOperationIds(periodKey);
}

/**
 * The contract a reroll brings in: a kind not on the board now. `reroll` is
 * the merc's reroll number in that period, from 1, so the id is new.
 * Null when every kind is on the board already.
 */
export function rotationRerollId(
	kind: ContractRotationKind,
	periodKey: string,
	board: readonly string[],
	reroll: number
): string | null {
	const taken = new Set(
		board.map((id) => parseRotationContractId(id)?.templateKey ?? "")
	);
	const open = poolOf(kind).filter((template) => !taken.has(template.key));
	if (open.length === 0 || reroll < 1) {
		return null;
	}
	const random = seededRandom(`renown-reroll-${kind}-${periodKey}-${reroll}`);
	return contractId(kind, periodKey, chooseWith(random, open).key, reroll);
}
