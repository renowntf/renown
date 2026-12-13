import type { GameServer } from "@amajorai/gamecloud";
import type { PlaylistId } from "@renown/game-data";
import { isPlaylistId } from "@renown/game-data";
import type { FleetStatus } from "./fleet";

/** The part of the Alchemy SDK client the fleet uses. */
export type AlchemyClient = {
	servers: {
		get(id: string): Promise<GameServer>;
		wake(id: string): Promise<unknown>;
		/** Puts a server to sleep (alchemy-fleet-idle.ts). */
		hibernate(id: string): Promise<unknown>;
	};
};

export type FleetPools = ReadonlyMap<PlaylistId, readonly string[]>;

/** A game server that reports to Renown right now. */
export type LiveServer = {
	connectAddress: string | null;
	serverId: string;
	/** When the report came in. A report without it counts as current. */
	syncedAt?: Date;
};

/**
 * A wake that got no clear answer: Alchemy failed half way or did not answer.
 * The server may be coming up and billed all the same, so the queue counts it
 * against the start limits.
 */
export class UncertainWake extends Error {
	constructor(cause: unknown) {
		super("The wake got no clear answer", { cause });
		this.name = "UncertainWake";
	}
}

export type FleetAnswer = {
	/**
	 * Renown ids of servers that reported a moment ago but sleep by now. Their
	 * last report is stale: nobody can join them.
	 */
	asleep: readonly string[];
	status: FleetStatus;
	/** Things an operator should fix. Each one is reported once. */
	warnings: readonly string[];
	/** True when this call sent a wake to Alchemy. */
	woke: boolean;
};

/**
 * Reads `RENOWN_FLEET_SERVERS` (`missions=id,id;expeditions=id`: the Alchemy
 * server ids of each playlist). A server id counts for the first playlist that
 * names it: one server cannot run two playlists.
 */
export function parseFleetPools(raw: string | undefined): {
	pools: FleetPools;
	problems: readonly string[];
} {
	const pools = new Map<PlaylistId, string[]>();
	const problems: string[] = [];
	const taken = new Set<string>();
	for (const part of (raw ?? "").split(";")) {
		const [name = "", list = ""] = part.trim().split("=");
		if (!name) {
			continue;
		}
		if (!isPlaylistId(name)) {
			problems.push(`RENOWN_FLEET_SERVERS names an unknown playlist: ${name}`);
			continue;
		}
		const ids = pools.get(name) ?? [];
		for (const id of list.split(",").map((entry) => entry.trim())) {
			if (!id) {
				continue;
			}
			if (taken.has(id)) {
				problems.push(`RENOWN_FLEET_SERVERS lists server ${id} twice`);
				continue;
			}
			taken.add(id);
			ids.push(id);
		}
		if (ids.length > 0) {
			pools.set(name, ids);
		}
	}
	return { pools, problems };
}

function splitAddress(address: string): { host: string; port: string | null } {
	const text = address.trim().toLowerCase();
	if (text.startsWith("[")) {
		const end = text.indexOf("]");
		return {
			host: text.slice(1, end),
			port: text.slice(end + 2) || null,
		};
	}
	const colon = text.lastIndexOf(":");
	// More than one colon without brackets is a bare IPv6 address.
	if (colon > 0 && text.indexOf(":") === colon) {
		return { host: text.slice(0, colon), port: text.slice(colon + 1) || null };
	}
	return { host: text, port: null };
}

/** The Renown server id is the name or slug of the Alchemy server. */
function sameName(live: LiveServer, server: GameServer): boolean {
	const id = live.serverId.toLowerCase();
	return id === server.slug?.toLowerCase() || id === server.name?.toLowerCase();
}

/**
 * The address the game reports is the one Alchemy gave the server. Host and
 * port must both match: several game servers can share one machine.
 */
function sameAddress(live: LiveServer, server: GameServer): boolean {
	if (!(live.connectAddress && server.connectAddress)) {
		return false;
	}
	const theirs = splitAddress(live.connectAddress);
	const ours = splitAddress(server.connectAddress);
	if (!(theirs.port && theirs.port === ours.port)) {
		return false;
	}
	const hosts = new Set<string>();
	for (const host of [
		server.ipv4,
		server.ipv6,
		server.hostname,
		server.platformHostname,
		ours.host,
	]) {
		if (host) {
			hosts.add(host.toLowerCase());
		}
	}
	return hosts.has(theirs.host);
}

/**
 * Whether a report to Renown comes from an Alchemy server. The two are tied
 * by name (the Renown server id is the name or slug of the Alchemy server) or
 * by address (the address the game reports is the one Alchemy gave it).
 */
export function reportsFrom(live: LiveServer, server: GameServer): boolean {
	return sameName(live, server) || sameAddress(live, server);
}

/**
 * The reports of each server of a pool, by Alchemy server id. A report counts
 * for one server only, and a name outranks an address: a report named after
 * one server is never taken for another on the same machine.
 */
export function reportsByServer(
	live: readonly LiveServer[],
	servers: readonly GameServer[]
): ReadonlyMap<string, readonly LiveServer[]> {
	const reports = new Map<string, LiveServer[]>();
	for (const entry of live) {
		const owner =
			servers.find((server) => sameName(entry, server)) ??
			servers.find((server) => sameAddress(entry, server));
		if (owner) {
			reports.set(owner.id, [...(reports.get(owner.id) ?? []), entry]);
		}
	}
	return reports;
}
