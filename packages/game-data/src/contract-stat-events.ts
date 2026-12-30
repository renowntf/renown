// What a contract about one stat counts on a game server: the game event, who
// it credits, the event field it adds up and the filters on its fields, as
// the plugin reads them (renown/contracts_events.inc, contracts_match.inc,
// and robots_counts.inc for the robot event).
//
// One table for every list written as stat keys: the season board and the
// weapon mastery contracts (season-contracts.ts), the Smissmas contracts (the
// API's smissmas-store.ts) and the daily contracts. Who an event credits is
// MASTERY_EVENT_ACTORS, the table class mastery counts with, plus the events
// class mastery does not count.
//
// Known limits of the game's events, so a stat and its contract can differ:
// - player_hurt names the merc who dealt the damage; a merc's own blast
//   damage (a rocket jump) is dealt by that merc, so it counts for damage.
// - npc_hurt is damage to an NPC boss: the Tank and the Halloween bosses
//   (Horseless Headless Horsemann, MONOCULUS, Merasmus).
// - mvm_tank_destroyed_by_players names no player, so Tanks are counted from
//   the plugin's robot event, which credits every merc who hit the Tank.

import { MASTERY_EVENT_ACTORS } from "./class-mastery-contracts";
import type {
	AdminContractDefinition,
	ContractDefinition,
} from "./contract-types";
import type { StatKey } from "./player-stats";
import { ROBOT_DESTROYED_EVENT } from "./robot-events";

/** The plugin's fields for one contract row. */
export interface ContractEventFields {
	actorField: string;
	actorType: "auto" | "index" | "userid";
	/**
	 * Empty, not missing: a missing amount field becomes the stat key on the
	 * way to the game server, and an event without that field counts 0.
	 */
	amountField: string;
	event: string;
	filters: Readonly<Record<string, string>>;
}

/** Who the events class mastery does not count credit. */
const MORE_EVENT_ACTORS: Readonly<
	Record<string, { field: string; type: ContractEventFields["actorType"] }>
> = {
	mvm_wave_complete: { field: "all", type: "auto" },
	npc_hurt: { field: "attacker_player", type: "userid" },
	player_hurt: { field: "attacker", type: "userid" },
	// Raised by the plugin for an Expedition team objective: every merc on
	// the server gets the count (contracts_events.inc).
	renown_team_objective: { field: "all", type: "index" },
};

/**
 * The plugin's fields for one event, crediting the merc the event is about
 * unless `actor` names another of its fields.
 */
export function contractEventFields(
	event: string,
	options: {
		actor?: string;
		amountField?: string;
		filters?: Readonly<Record<string, string>>;
	} = {}
): ContractEventFields {
	const actor = MASTERY_EVENT_ACTORS[event] ?? MORE_EVENT_ACTORS[event];
	if (!actor) {
		throw new Error(`No actor for contract event ${event}`);
	}
	return {
		actorField: options.actor ?? actor.field,
		actorType: actor.type,
		amountField: options.amountField ?? "",
		event,
		filters: options.filters ?? {},
	};
}

const robots = (filters: Readonly<Record<string, string>> = {}) =>
	contractEventFields(ROBOT_DESTROYED_EVENT, { filters });

/**
 * The event each stat key is counted from. A stat key that is not here has
 * no game event a contract can count it from.
 */
export const STAT_KEY_EVENTS: Readonly<
	Partial<Record<StatKey, ContractEventFields>>
> = {
	assists: contractEventFields("player_death", { actor: "assister" }),
	backstabs: contractEventFields("player_death", {
		filters: { customkill: "2" },
	}),
	bombResets: contractEventFields("mvm_bomb_reset_by_player"),
	bossDamage: contractEventFields("npc_hurt", { amountField: "damageamount" }),
	buildingsBuilt: contractEventFields("player_builtobject"),
	buildingsDestroyed: contractEventFields("object_destroyed"),
	creditsCollected: contractEventFields("mvm_pickup_currency", {
		amountField: "currency",
	}),
	damage: contractEventFields("player_hurt", { amountField: "damageamount" }),
	damageTaken: contractEventFields("player_hurt", {
		actor: "userid",
		amountField: "damageamount",
	}),
	giantsKilled: robots({ giant: "1" }),
	headshots: contractEventFields("player_death", {
		// 51 is a headshot with the Hitman's Heatmaker.
		filters: { customkill: "1|51" },
	}),
	healing: contractEventFields("player_healed", { amountField: "amount" }),
	kills: contractEventFields("player_death"),
	missionsCompleted: contractEventFields("mvm_mission_complete"),
	revives: contractEventFields("revive_player_complete"),
	robotsKilled: robots(),
	sentryBustersDestroyed: robots({ robot: "sentry-buster" }),
	tanksDestroyed: robots({ robot: "tank" }),
	wavesCleared: contractEventFields("mvm_wave_complete"),
};

/** The plugin's fields for a stat key, or undefined when none counts it. */
export function statKeyEvent(
	statKey: StatKey
): ContractEventFields | undefined {
	return STAT_KEY_EVENTS[statKey];
}

/** The plugin's fields for a stat key that a game event counts. */
export function requiredStatKeyEvent(statKey: StatKey): ContractEventFields {
	const fields = STAT_KEY_EVENTS[statKey];
	if (!fields) {
		throw new Error(`No game event counts the stat ${statKey}`);
	}
	return fields;
}

/**
 * A contract as a row of the game server's list: counted by `fields`, in
 * every mode, map and mission. The id is kept, so the progress a game server
 * reports lands on the contract the site shows.
 */
export function statContractServerRow(
	contract: ContractDefinition & { badge?: string; season?: string },
	fields: ContractEventFields,
	options: { displayName?: string; goal?: number } = {}
): AdminContractDefinition {
	const goal = options.goal ?? contract.goal;
	return {
		actorField: fields.actorField,
		actorType: fields.actorType,
		amountField: fields.amountField,
		...(contract.badge === undefined ? {} : { badge: contract.badge }),
		cadence: contract.cadence,
		description: contract.description,
		displayName: options.displayName ?? contract.title,
		event: fields.event,
		filters: fields.filters,
		goal,
		id: contract.id,
		map: "any",
		mapId: "any",
		mission: "any",
		mode: "any",
		progress: 0,
		reward: contract.reward,
		...(contract.season === undefined ? {} : { season: contract.season }),
		statKey: contract.statKey,
		target: goal,
		title: contract.title,
	};
}
