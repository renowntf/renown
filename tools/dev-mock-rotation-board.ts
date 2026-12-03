// Drawing the boards of the rotation mock (see dev-mock-rotation.ts): the
// daily orders are seeded with the UTC date and the weekly operations with
// the week (from Tuesday 00:00 UTC), so a board stays the same all day or
// all week. EXAMPLE DATA ONLY.

import { findMapById, MVM_MISSIONS } from "../packages/game-data/src/index";
import { choose, mulberry32, shuffled } from "./dev-mock/random";
import { DAY } from "./dev-mock/time";
import {
	DAILY_POOL,
	DAILY_SCRAP,
	type MockContract,
	type Template,
	WEEKLY_POOL,
	WEEKLY_SCRAP,
} from "./dev-mock-rotation-pool";

const DAILY_COUNT = 3;

// Stock missions a squad can clear in an evening.
const MISSIONS = MVM_MISSIONS.filter((mission) =>
	["normal", "intermediate", "advanced"].includes(mission.difficulty)
);
const MAP_IDS = [...new Set(MISSIONS.map((mission) => mission.mapId))];

// ---------- Days and weeks, in UTC ----------

export function dayStart(now: number): number {
	return Math.floor(now / DAY) * DAY;
}

/** The last Tuesday 00:00 UTC at or before now. */
export function weekStart(now: number): number {
	const today = dayStart(now);
	const back = (new Date(today).getUTCDay() - 2 + 7) % 7;
	return today - back * DAY;
}

export function dateKey(time: number): string {
	return new Date(time).toISOString().slice(0, 10);
}

// ---------- Building contracts ----------

function build(
	template: Template,
	random: () => number,
	id: string,
	scrap: number
): MockContract {
	const goal = choose(random, template.goals);
	const contract: MockContract = {
		description: "",
		goal,
		id,
		progress: 0,
		reward: { metalScrap: scrap, xp: template.xp },
		statKey: template.statKey,
		title: template.title,
	};
	if (template.scope === "mission") {
		const mission = choose(random, MISSIONS);
		contract.missionId = mission.id;
		contract.mapId = mission.mapId;
		contract.description = template.describe(goal, mission.name);
		if (template.key === "operation") {
			contract.title = `Operation ${mission.name}`;
		}
	} else if (template.scope === "map") {
		const mapId = choose(random, MAP_IDS);
		contract.mapId = mapId;
		contract.description = template.describe(goal, findMapById(mapId)?.label ?? mapId);
	} else {
		contract.description = template.describe(goal, "");
	}
	return contract;
}

export function dailyOrders(day: string): MockContract[] {
	const random = mulberry32(`renown-daily-${day}`);
	return shuffled(random, DAILY_POOL)
		.slice(0, DAILY_COUNT)
		.map((template) => build(template, random, `daily-${day}-${template.key}`, DAILY_SCRAP));
}

export function weeklyOperations(week: string): MockContract[] {
	const random = mulberry32(`renown-weekly-${week}`);
	const count = 5 + Math.floor(random() * 3);
	return shuffled(random, WEEKLY_POOL)
		.slice(0, count)
		.map((template) => build(template, random, `weekly-${week}-${template.key}`, WEEKLY_SCRAP));
}

/** A new order for a reroll: one whose kind is not on the board today. */
export function replacement(
	day: string,
	taken: readonly MockContract[],
	count: number
): MockContract {
	const random = mulberry32(`renown-reroll-${day}-${count}`);
	const used = new Set(taken.map((contract) => contract.statKey));
	const open = DAILY_POOL.filter((template) => !used.has(template.statKey));
	const template = choose(random, open.length > 0 ? open : DAILY_POOL);
	return build(template, random, `daily-${day}-r${count}-${template.key}`, DAILY_SCRAP);
}
