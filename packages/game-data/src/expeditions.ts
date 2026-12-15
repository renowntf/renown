// Free-for-all Expeditions: a public server anyone joins at any time, with
// robots that never stop coming. This file holds what the API, the site and
// the plugin share about them: the map pool, the server limits, the threat
// rule and the server list the Expeditions card shows.
//
// Map pool: every stock MvM map, plus the normal TF2 maps that run through
// AOT once they pass the AOT self-test suite. A new map (the giant merged map
// of the giant-map prototype, for one) joins the pool by a line in
// EXPEDITION_AOT_MAPS and nothing else.

/** Where a normal map stands with the AOT self-test suite. */
export type ExpeditionSuite = "pass" | "pending";

export interface ExpeditionAotMap {
	mapId: string;
	suite: ExpeditionSuite;
}

/**
 * Normal maps for Expeditions through AOT. Only those that pass the suite
 * are in the pool (AOT runs of 30 Nov 2026: Badlands 7 of 7 waves; Foundry,
 * Viaduct, Upward and 2Fort wait on queued fixes).
 */
export const EXPEDITION_AOT_MAPS: readonly ExpeditionAotMap[] = [
	{ mapId: "cp_badlands", suite: "pass" },
	{ mapId: "cp_foundry", suite: "pending" },
	{ mapId: "koth_viaduct", suite: "pending" },
	{ mapId: "pl_upward", suite: "pending" },
	{ mapId: "ctf_2fort", suite: "pending" },
];

/** True when a normal map passed the AOT suite and may host Expeditions. */
export function isExpeditionAotMap(mapId: string): boolean {
	return EXPEDITION_AOT_MAPS.some(
		(entry) => entry.mapId === mapId && entry.suite === "pass"
	);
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
	/** Most robots at once. */
	robotCap: 24,
	/** Robots at once with no mercs: base + per merc x mercs, up to the cap
	 * (#88 follow-up: a solo merc fights 8, a full squad of 6 fights 23). */
	robotBase: 5,
	/** Robots at once added by each merc present. */
	robotsPerMerc: 3,
	/** The threat ceiling: base + per merc x mercs present. */
	threatBase: 6,
	threatPerMerc: 2,
} as const;

/** The highest threat this many mercs can reach. */
export function expeditionThreatCeiling(
	mercs: number,
	base: number = EXPEDITION_LIMITS.threatBase,
	perMerc: number = EXPEDITION_LIMITS.threatPerMerc
): number {
	return Math.max(
		1,
		Math.trunc(base + perMerc * Math.max(0, Math.trunc(mercs)))
	);
}

/** "Threat 7": the word players see instead of a wave number. */
export function threatLabel(threat: number): string {
	return `Threat ${Math.max(1, Math.trunc(threat))}`;
}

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
	id: string;
	label: string;
	location?: string | null;
	mapId: string;
	maxPlayers: number;
	mode: string;
	pingUrl?: string | null;
	playlistId?: string;
	players: number;
	threat?: number | null;
}

/** One line of the Expeditions card. */
export interface ExpeditionServerView {
	/** Null when the address is not safe to put in a link. */
	connectAddress: string | null;
	full: boolean;
	id: string;
	label: string;
	location: string | null;
	mapId: string;
	maxPlayers: number;
	pingUrl: string | null;
	players: number;
	/** Null from a plugin older than threat. */
	threat: number | null;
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
				full: players >= maxPlayers,
				id: server.id,
				label: server.label,
				location: server.location ?? null,
				mapId: server.mapId,
				maxPlayers,
				pingUrl: server.pingUrl ?? null,
				players,
				threat:
					typeof server.threat === "number" && server.threat >= 1
						? Math.trunc(server.threat)
						: null,
			};
		})
		.sort(
			(a, b) =>
				Number(a.full) - Number(b.full) ||
				b.players - a.players ||
				a.id.localeCompare(b.id)
		);
}
