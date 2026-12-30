// Free-for-all Expeditions: a public server anyone joins at any time, with
// robots that never stop coming. This file holds what the API, the site and
// the plugin share about them: the map pool, the server limits and the server
// list the Expeditions card shows.
//
// Map pool: every stock MvM map, plus the normal TF2 maps that run through
// AOT once they pass their test run (aot-map-pool.ts, issue #164). A map
// joins the pool by its line there and nothing else.

import { openServerSlots } from "./activity";
import { AOT_MAP_POOL, isAotPoolMap } from "./aot-map-pool";

/** Where a normal map stands with its AOT test run. */
export type ExpeditionSuite = "pass" | "pending";

export interface ExpeditionAotMap {
	mapId: string;
	suite: ExpeditionSuite;
}

/** Every normal map, and whether it may host Expeditions through AOT. */
export const EXPEDITION_AOT_MAPS: readonly ExpeditionAotMap[] =
	AOT_MAP_POOL.map((map) => ({
		mapId: map.mapId,
		suite: map.status === "pass" ? "pass" : "pending",
	}));

/** True when a normal map passed its AOT test run and may host Expeditions. */
export function isExpeditionAotMap(mapId: string): boolean {
	return isAotPoolMap(mapId);
}

/**
 * The defaults of an Expedition server. The plugin has the same numbers as
 * cvars (renown_expedition_*), and an admin can change them (tunables.ts,
 * party section).
 */
export const EXPEDITION_LIMITS = {
	/** Most mercs on one server: 32, a public server like any TF2 server.
	 * A drop-in team is not held to 6 or Big Squad's 10 (party.ts teamSize). */
	maxMercs: 32,
} as const;

/**
 * What every merc gets in an Expedition, on top of endless ammo and metal. The
 * same numbers as the plugin's renown_expedition_boost_* defaults: `regen` is
 * health a second, the others are times stock.
 */
export const EXPEDITION_BOOSTS = {
	fireRate: 1.2,
	maxHealth: 1.25,
	regen: 5,
	reload: 1.25,
} as const;

/** How much more than stock a boost is, in whole percent. */
export function boostPercent(scale: number): number {
	return Math.round((scale - 1) * 100);
}

/** The boosts in one line, as the site shows them. */
export const EXPEDITION_BOOSTS_LINE = `Every merc is boosted: endless ammo and metal, ${EXPEDITION_BOOSTS.regen} health back every second, ${boostPercent(EXPEDITION_BOOSTS.fireRate)}% faster attacks, ${boostPercent(EXPEDITION_BOOSTS.reload)}% faster reloads and ${boostPercent(EXPEDITION_BOOSTS.maxHealth)}% more max health`;

/** A plain host:port, the only thing a steam://connect link may carry. */
export function isConnectAddress(value: unknown): value is string {
	return (
		typeof value === "string" && /^[A-Za-z0-9.-]{1,120}:[0-9]{1,5}$/.test(value)
	);
}

/** The link that opens TF2 on a server, or null for an unsafe address. */
export function steamConnectUrl(address: unknown): string | null {
	return isConnectAddress(address) ? `steam://connect/${address}` : null;
}

/** What the server list needs of a live server (ActivityServer has it). */
export interface ExpeditionServerSource {
	connectAddress: string | null;
	/** Slots held for mercs who dropped out or whom the queue sent there;
	 *  missing from an older API. */
	heldSlots?: number;
	id: string;
	label: string;
	location?: string | null;
	mapId: string;
	maxPlayers: number;
	mode: string;
	pingUrl?: string | null;
	players: number;
	playlistId?: string;
}

/** One line of the Expeditions card. */
export interface ExpeditionServerView {
	/** Null when the address is not safe to put in a link. */
	connectAddress: string | null;
	/** True when nobody new can get on: its open slots may all be held. */
	full: boolean;
	/** Slots held for mercs who dropped out or whom the queue sent there. */
	held: number;
	id: string;
	label: string;
	location: string | null;
	mapId: string;
	maxPlayers: number;
	pingUrl: string | null;
	players: number;
}

/**
 * The live Expedition servers, open ones first, then the busiest: drop in
 * where the fight is.
 */
export function expeditionServerViews(
	servers: readonly ExpeditionServerSource[]
): ExpeditionServerView[] {
	return servers
		.filter(
			(server) =>
				server.playlistId === "expeditions" ||
				(server.playlistId === undefined && server.mode === "expedition")
		)
		.map((server) => {
			const maxPlayers = Math.max(0, Math.trunc(server.maxPlayers));
			const players = Math.max(0, Math.trunc(server.players));
			return {
				connectAddress: isConnectAddress(server.connectAddress)
					? server.connectAddress
					: null,
				full: openServerSlots(server) === 0,
				held: Math.max(0, Math.trunc(server.heldSlots ?? 0)),
				id: server.id,
				label: server.label,
				location: server.location ?? null,
				mapId: server.mapId,
				maxPlayers,
				pingUrl: server.pingUrl ?? null,
				players,
			};
		})
		.sort(
			(a, b) =>
				Number(a.full) - Number(b.full) ||
				b.players - a.players ||
				a.id.localeCompare(b.id)
		);
}
