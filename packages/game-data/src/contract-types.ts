// The shapes of a contract: the built-in ones, the season and mastery kinds,
// and the looser form Admin stores.

import type { GameModeId } from "./modes";
import type { StatKey } from "./player-stats";

export type ContractCadence = "daily" | "weekly" | "season" | "loop";

export interface ContractReward {
	badge: string;
	bonusXp: number;
	cosmetic: string;
	title: string;
}

export interface ContractDefinition {
	/** The event field naming the merc it credits, or "all". */
	actorField?: string;
	actorType?: "auto" | "index" | "userid" | "team";
	amountField?: string;
	cadence: ContractCadence;
	description: string;
	event?: string;
	filters?: Readonly<Record<string, string>>;
	goal: number;
	id: string;
	mapId: string;
	mission?: string;
	mode: GameModeId;
	/** Set on a bonus objective: the id of its contract. */
	parent?: string;
	/** What one count adds. Default 1. */
	points?: number;
	progress: number;
	reward: ContractReward;
	statKey: StatKey;
	title: string;
}

export interface SeasonContractDefinition extends ContractDefinition {
	badge: string;
	/** A holiday contract, shown only while its theme is on (smissmas.ts). */
	holiday?: "smissmas";
	season: string;
}

export interface MasteryContractDefinition extends ContractDefinition {
	bonusXp: number;
	className: string;
	masteryLevel: number;
	weaponName: string;
}

export interface AdminContractDefinition {
	actorField?: string;
	actorType?: "auto" | "index" | "userid" | "team";
	amountField?: string;
	badge?: string;
	bonusXp?: number;
	cadence?: ContractCadence;
	className?: string;
	description?: string;
	displayName?: string;
	event?: string;
	filters?: Readonly<Record<string, string>>;
	goal?: number;
	holiday?: "smissmas";
	id?: string;
	map?: string;
	mapId?: string;
	masteryLevel?: number;
	mission?: string;
	mode?: GameModeId | "any";
	parent?: string;
	points?: number;
	progress?: number;
	reward?: ContractReward;
	rewards?: ContractReward;
	season?: string;
	statKey?: StatKey;
	target?: number;
	title?: string;
	weaponName?: string;
}

/** A reward that gives nothing, for contracts paid in XP alone. */
export function emptyContractReward(): ContractReward {
	return { badge: "", bonusXp: 0, cosmetic: "", title: "" };
}
