// What the contract board says about a contract, with no React: where it is
// played, the map whose photo a weekly card shows, why Reroll is off and the
// rerolls note.

import {
	findMapById,
	MVM_MISSIONS,
	parseRotationContractId,
	steamRequiredLine,
} from "@renown/game-data";

import { zoneTime } from "@/lib/time-zone/format";

import type {
	ContractRotation,
	DailyRotation,
	RotationContract,
} from "../contract-rotation";

/** "Mission · Map", the map alone, or empty for any map. */
export function placeOf(contract: RotationContract): string {
	const map = contract.mapId
		? (findMapById(contract.mapId)?.label ?? null)
		: null;
	const mission = contract.missionId
		? MVM_MISSIONS.find(
				(entry) =>
					entry.id === contract.missionId ||
					entry.popfile === contract.missionId
			)
		: undefined;
	if (mission) {
		const missionMap = findMapById(mission.mapId)?.label ?? map;
		return missionMap ? `${mission.name} · ${missionMap}` : mission.name;
	}
	return map ?? "";
}

/** The map a weekly operation's photo shows: its own, else its mission's. */
export function photoMapId(contract: RotationContract): string | null {
	return (
		contract.mapId ??
		MVM_MISSIONS.find((entry) => entry.id === contract.missionId)?.mapId ??
		null
	);
}

/** Where rerolls come from, as the board's Rerolls plate says it. A Contract
 *  Reroll is not sold: the API refuses to sell a consumable. */
export const REROLL_SOURCES =
	"One free reroll a day. Contract Rerolls from daily duty and the season pass give more.";

/** Why the Reroll button is off, short for the card and long for hover. */
export interface RerollBlock {
	long: string;
	short: string;
}

/** What stops every reroll of this visitor: signed out, or no Steam account. */
function accountBlock(
	authenticated: boolean,
	daily: DailyRotation,
	what: "operation" | "order"
): RerollBlock | null {
	if (!authenticated) {
		return {
			long: `Sign in with Steam to reroll an ${what}.`,
			short: "Sign in to reroll",
		};
	}
	// Signed in, the API leaves the free reroll out only without Steam.
	return daily.freeReroll === null && daily.rerollsLeft <= 0
		? {
				long: `${steamRequiredLine("reroll")}.`,
				short: "Link Steam to reroll",
			}
		: null;
}

export function rerollBlock(
	authenticated: boolean,
	rotation: ContractRotation,
	zone: string
): RerollBlock | null {
	const { daily } = rotation;
	const account = accountBlock(authenticated, daily, "order");
	if (account || daily.rerollsLeft > 0) {
		return account;
	}
	return {
		long: `Your free reroll comes back at ${zoneTime(daily.resetsAt, zone)}. A Contract Reroll from daily duty or the season pass gives one more.`,
		short: "No rerolls left today",
	};
}

/** Why no weekly operation can be rerolled now. One always takes a Contract
 * Reroll, never the free reroll of the day. */
export function weeklyRerollBlock(
	authenticated: boolean,
	rotation: ContractRotation
): RerollBlock | null {
	const { daily } = rotation;
	const account = accountBlock(authenticated, daily, "operation");
	if (account || (daily.rerollItems ?? 0) > 0) {
		return account;
	}
	return {
		long: "A weekly operation takes a Contract Reroll, not the free one. Daily duty and the season pass give them.",
		short: "Needs a Contract Reroll",
	};
}

/** Why one contract's button is off: the board's reason, or that this contract
 * is itself a reroll. The API swaps an order once a day, an operation once a
 * week. */
export function orderRerollBlock(
	board: RerollBlock | null,
	contract: RotationContract
): RerollBlock | null {
	if (board) {
		return board;
	}
	const id = parseRotationContractId(contract.id);
	if (!id || id.reroll === 0) {
		return null;
	}
	return {
		long:
			id.kind === "weekly"
				? "You rerolled this operation already. Each operation can be rerolled once a week."
				: "You rerolled this order already. Each order can be rerolled once a day.",
		short: "Rerolled already",
	};
}

/** "2 rerolls left", or the free reroll and the Contract Rerolls held. */
export function rerollNote(daily: DailyRotation): string {
	if (daily.freeReroll !== null && daily.rerollItems !== null) {
		return `${daily.freeReroll ? "Free reroll ready" : "Free reroll used"} · ${daily.rerollItems} Contract ${daily.rerollItems === 1 ? "Reroll" : "Rerolls"}`;
	}
	return `${daily.rerollsLeft} ${daily.rerollsLeft === 1 ? "reroll" : "rerolls"} left`;
}
