// Daily orders and weekly operations: the rotating contracts, as the site
// reads them from the API. Engineering owns the rotation and the pay; this
// file only reads their answer. Every field is checked here, so when the
// final shape differs from the proposal (fumadocs contracts-rotation.mdx)
// only this file changes.
//
//   GET  /api/renown/contracts/rotation
//     { daily:  { resetsAt, rerollsLeft, contracts: [Contract] },
//       weekly: { resetsAt, contracts: [Contract], bonus: { reward, completed } },
//       finished? }   (contracts finished all time, signed in only)
//   POST /api/renown/contracts/reroll  { contractId }
//     { contract: Contract, rerollsLeft? }   (a bare Contract is read too)
//   POST /api/renown/contracts/track  { contractId, tracked }
//     { tracked: [contract id] }   (every contract tracked now)
//
//   Contract: { id, title, description, statKey, goal, progress, mapId?,
//               missionId?, reward: { xp, bars }, completedAt?,
//               tracked? }

import { rotationResets } from "@renown/game-data";

import { siteNow } from "./site-clock";

/** What an order pays: XP and Australium bars, each a whole number. */
export interface RotationReward {
	bars: number;
	xp: number;
}

export interface RotationContract {
	/** When it was finished, or null. */
	completedAt: string | null;
	description: string;
	/** Finished: progress reached the goal, or the API says completed. */
	done: boolean;
	goal: number;
	id: string;
	mapId: string | null;
	missionId: string | null;
	/** Never above the goal. */
	progress: number;
	reward: RotationReward;
	statKey: string;
	title: string;
	/** In the merc's side panel in game. */
	tracked: boolean;
}

export interface DailyRotation {
	contracts: readonly RotationContract[];
	/** The day's free reroll is still unspent. Null when the API does not say. */
	freeReroll: boolean | null;
	/** Contract Reroll items held. Null when the API does not say. */
	rerollItems: number | null;
	/** Free reroll plus Contract Reroll items. 0 when signed out. */
	rerollsLeft: number;
	/** ISO time of the next 00:00 UTC. */
	resetsAt: string;
}

export interface WeeklyBonus {
	completed: boolean;
	reward: RotationReward;
}

export interface WeeklyRotation {
	bonus: WeeklyBonus;
	contracts: readonly RotationContract[];
	/** ISO time of the next Tuesday 00:00 UTC. */
	resetsAt: string;
}

export interface ContractRotation {
	daily: DailyRotation;
	/** Contracts the merc has finished, all time. Null signed out, or when the
	 * API does not say. */
	finished: number | null;
	weekly: WeeklyRotation;
}

export interface RerollAnswer {
	contract: RotationContract;
	/** Null when the API answered with the bare contract. */
	rerollsLeft: number | null;
}

/** More than this and the strip is not a strip any more. */
const MAX_DAILY = 5;
const MAX_WEEKLY = 10;

type Bag = Record<string, unknown>;

function bag(value: unknown): Bag | null {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Bag)
		: null;
}

/** The first of these keys that is present. Lets an alias stand in while
 * the API's names are not final. */
function pick(source: Bag, ...keys: string[]): unknown {
	for (const key of keys) {
		if (source[key] !== undefined && source[key] !== null) {
			return source[key];
		}
	}
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

function text(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function isoTime(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** The next 00:00 UTC after `now`, by game-data's rotation rules. */
export function nextDailyReset(now: number): string {
	return rotationResets(now).daily;
}

/** The next Tuesday 00:00 UTC after `now`, by game-data's rotation rules. */
export function nextWeeklyReset(now: number): string {
	return rotationResets(now).weekly;
}

/** The API's reset time, or the rule's own when it sent none (or one in the
 * past, which would show a countdown below zero). */
function resetTime(value: unknown, fallback: string, now: number): string {
	const at = isoTime(value);
	return at && Date.parse(at) > now ? at : fallback;
}

export function parseReward(value: unknown): RotationReward {
	const reward = bag(value) ?? {};
	return {
		bars: whole(pick(reward, "bars")),
		xp: whole(pick(reward, "xp", "bonusXp")),
	};
}

export function parseRotationContract(value: unknown): RotationContract | null {
	const entry = bag(value);
	if (!entry) {
		return null;
	}
	const id = text(entry.id);
	const title = text(entry.title);
	const goal = whole(pick(entry, "goal", "target"));
	if (!(id && title && goal > 0)) {
		return null;
	}
	const progress = Math.min(whole(pick(entry, "progress", "value")), goal);
	const completedAt = isoTime(entry.completedAt);
	return {
		completedAt,
		description: text(pick(entry, "description", "objective")),
		done: completedAt !== null || entry.completed === true || progress >= goal,
		goal,
		id,
		mapId: text(pick(entry, "mapId", "map")) || null,
		missionId: text(pick(entry, "missionId", "mission")) || null,
		progress,
		reward: parseReward(entry.reward),
		statKey: text(entry.statKey),
		title,
		tracked: entry.tracked === true,
	};
}

function contractList(value: unknown, max: number): RotationContract[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const seen = new Set<string>();
	const list: RotationContract[] = [];
	for (const item of value) {
		const contract = parseRotationContract(item);
		if (contract && !seen.has(contract.id)) {
			seen.add(contract.id);
			list.push(contract);
		}
	}
	return list.slice(0, max);
}

/**
 * Reads GET /api/renown/contracts/rotation. Null when the answer holds
 * neither a daily nor a weekly part. A part that is missing comes back with
 * no contracts and the rule's own reset time.
 */
export function parseRotation(
	value: unknown,
	now: number = siteNow()
): ContractRotation | null {
	const answer = bag(value);
	if (!answer) {
		return null;
	}
	const dailyBag = bag(answer.daily);
	const weeklyBag = bag(answer.weekly);
	if (!(dailyBag || weeklyBag)) {
		return null;
	}
	const daily = dailyBag ?? {};
	const weekly = weeklyBag ?? {};
	const free = pick(daily, "freeReroll", "freeRerollLeft");
	const items = pick(daily, "rerollItems", "rerollsHeld");
	const weeklyContracts = contractList(
		pick(weekly, "contracts", "operations"),
		MAX_WEEKLY
	);
	const bonus = bag(weekly.bonus) ?? {};
	return {
		daily: {
			contracts: contractList(pick(daily, "contracts", "orders"), MAX_DAILY),
			freeReroll: typeof free === "boolean" ? free : null,
			rerollItems: items === undefined ? null : whole(items),
			rerollsLeft: whole(pick(daily, "rerollsLeft", "rerolls")),
			resetsAt: resetTime(
				pick(daily, "resetsAt", "resetAt"),
				nextDailyReset(now),
				now
			),
		},
		finished:
			typeof answer.finished === "number" ? whole(answer.finished) : null,
		weekly: {
			bonus: {
				completed:
					bonus.completed === true ||
					(weeklyContracts.length > 0 &&
						weeklyContracts.every((contract) => contract.done) &&
						bonus.completed !== false),
				reward: parseReward(bonus.reward),
			},
			contracts: weeklyContracts,
			resetsAt: resetTime(
				pick(weekly, "resetsAt", "resetAt"),
				nextWeeklyReset(now),
				now
			),
		},
	};
}

/** Reads POST /api/renown/contracts/reroll: `{ contract, rerollsLeft }`, or
 * the new contract on its own. */
export function parseRerollAnswer(value: unknown): RerollAnswer | null {
	const answer = bag(value);
	if (!answer) {
		return null;
	}
	const wrapped = bag(answer.contract);
	const contract = parseRotationContract(wrapped ?? answer);
	if (!contract) {
		return null;
	}
	const left = wrapped ? pick(answer, "rerollsLeft", "rerolls") : undefined;
	return {
		contract,
		rerollsLeft: typeof left === "number" ? whole(left) : null,
	};
}

/** The boards after a reroll: the new contract in the old one's place, and one
 * reroll fewer. An order takes the free one first, then an item; a weekly
 * operation always takes an item. */
export function withReroll(
	rotation: ContractRotation,
	oldId: string,
	answer: RerollAnswer
): ContractRotation {
	const { daily, weekly } = rotation;
	const isWeekly = weekly.contracts.some((contract) => contract.id === oldId);
	const spentFree = !isWeekly && daily.freeReroll === true;
	const swap = (contract: RotationContract) =>
		contract.id === oldId ? answer.contract : contract;
	return {
		...rotation,
		daily: {
			...daily,
			contracts: daily.contracts.map(swap),
			freeReroll: spentFree ? false : daily.freeReroll,
			rerollItems:
				daily.rerollItems === null || spentFree
					? daily.rerollItems
					: Math.max(0, daily.rerollItems - 1),
			rerollsLeft: answer.rerollsLeft ?? Math.max(0, daily.rerollsLeft - 1),
		},
		weekly: { ...weekly, contracts: weekly.contracts.map(swap) },
	};
}

/** The contract that took the place of `oldId` between two answers of the same
 * day or week, or null while the old one is still there. */
export function rerolledTo(
	before: ContractRotation,
	after: ContractRotation,
	oldId: string
): RotationContract | null {
	for (const board of ["daily", "weekly"] as const) {
		const place = before[board].contracts.findIndex(({ id }) => id === oldId);
		if (place !== -1) {
			const now = after[board].contracts[place];
			return now &&
				now.id !== oldId &&
				after[board].resetsAt === before[board].resetsAt
				? now
				: null;
		}
	}
	return null;
}

/** Reads POST /api/renown/contracts/track: the ids tracked now. */
export function parseTrackAnswer(value: unknown): readonly string[] | null {
	const ids = bag(value)?.tracked;
	return Array.isArray(ids)
		? ids.filter((id): id is string => typeof id === "string")
		: null;
}

/** The boards with exactly these contracts tracked. */
export function withTracked(
	rotation: ContractRotation,
	ids: readonly string[]
): ContractRotation {
	const mark = (contract: RotationContract): RotationContract => ({
		...contract,
		tracked: ids.includes(contract.id),
	});
	return {
		...rotation,
		daily: {
			...rotation.daily,
			contracts: rotation.daily.contracts.map(mark),
		},
		weekly: {
			...rotation.weekly,
			contracts: rotation.weekly.contracts.map(mark),
		},
	};
}

/** Daily orders finished today. */
export function dailyDone(rotation: ContractRotation): number {
	return rotation.daily.contracts.filter((contract) => contract.done).length;
}

/** Time left in words a player reads at a glance: "5 h 12 m", "3 d 4 h",
 * "12 m", "under a minute". */
export function timeLeft(ms: number): string {
	if (ms < 60_000) {
		return "under a minute";
	}
	const minutes = Math.floor(ms / 60_000);
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const rest = minutes % 60;
	if (days > 0) {
		return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
	}
	if (hours > 0) {
		return `${hours} h ${rest} m`;
	}
	return `${rest} m`;
}
