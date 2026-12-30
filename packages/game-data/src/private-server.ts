// Private servers of the Renown Pass (renown.tf/private). A Pass holder
// takes one empty public server for themselves and picks who may join it by
// Steam ID. The API decides everything (apps/server private-server-store.ts);
// the site shows what it answers. See docs/internal/private-servers.md.

import { playerNameText } from "./chat";
import { isRecord } from "./lib/numbers";

/** Most mercs one private server's list holds, its host among them. The
 * plugin keeps as many (renown/private_server.inc). */
export const PRIVATE_SERVER_ALLOW_MAX = 64;

/** An open private server nobody is on goes back to the public pool after
 * this many minutes. */
export const PRIVATE_SERVER_IDLE_MINUTES = 15;

/** The longest Renown Pass staff give in one go, in days. */
export const PASS_DAYS_MAX = 366;

const STEAM_ID64 = /^[0-9]{17}$/;
const STEAM_PROFILE =
	/^https?:\/\/steamcommunity\.com\/profiles\/([0-9]{17})\/?$/;
/** What a server may be reached by: a plain host and port, so it is safe in
 * a steam://connect link. */
const CONNECT_ADDRESS = /^[A-Za-z0-9.-]{1,120}:[0-9]{1,5}$/;

/** One merc on the list. */
export interface PrivateServerPerson {
	image: string | null;
	/** Null for a Steam ID with no Renown account. */
	name: string | null;
	steamId: string;
}

/** The host's own private server. */
export interface PrivateServerView {
	/** Who may join, the host first. */
	allow: PrivateServerPerson[];
	/** It goes back to the public pool when the run in progress is over. */
	closing: boolean;
	/** Null until the server shuts out everyone else (`ready`). */
	connectAddress: string | null;
	label: string;
	maxPlayers: number;
	players: number;
	/** The game server has the list and turns everyone else away. */
	ready: boolean;
}

/** A private server another merc let the player on. */
export interface PrivateServerInvite {
	connectAddress: string | null;
	host: PrivateServerPerson;
	label: string;
	ready: boolean;
}

/** The answer of GET /api/renown/private-server, and of every change. */
export interface PrivateServerAnswer {
	invited: PrivateServerInvite[];
	/** The player's Renown Pass, null without one in force. */
	pass: { until: string } | null;
	server: PrivateServerView | null;
}

/**
 * The SteamID64 in what a merc typed: the 17 digits, or the address of a
 * Steam profile that has them. Null for anything else.
 */
export function steamIdFrom(typed: string): string | null {
	const text = typed.trim();
	if (STEAM_ID64.test(text)) {
		return text;
	}
	return STEAM_PROFILE.exec(text)?.[1] ?? null;
}

const textOf = (value: unknown): string =>
	typeof value === "string" ? value : "";

const countOf = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;

function addressOf(value: unknown): string | null {
	return typeof value === "string" && CONNECT_ADDRESS.test(value)
		? value
		: null;
}

function parsePerson(value: unknown): PrivateServerPerson | null {
	if (!(isRecord(value) && STEAM_ID64.test(textOf(value.steamId)))) {
		return null;
	}
	return {
		image: textOf(value.image) || null,
		name: playerNameText(value.name) || null,
		steamId: textOf(value.steamId),
	};
}

function parseView(value: unknown): PrivateServerView | null {
	if (!(isRecord(value) && Array.isArray(value.allow))) {
		return null;
	}
	return {
		allow: value.allow.flatMap((entry) => parsePerson(entry) ?? []),
		closing: value.closing === true,
		connectAddress: addressOf(value.connectAddress),
		label: textOf(value.label),
		maxPlayers: countOf(value.maxPlayers),
		players: countOf(value.players),
		ready: value.ready === true,
	};
}

function parseInvite(value: unknown): PrivateServerInvite | null {
	const host = isRecord(value) ? parsePerson(value.host) : null;
	return isRecord(value) && host
		? {
				connectAddress: addressOf(value.connectAddress),
				host,
				label: textOf(value.label),
				ready: value.ready === true,
			}
		: null;
}

/** The private server answer, or null when it is not one. */
export function parsePrivateServer(value: unknown): PrivateServerAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.invited))) {
		return null;
	}
	const until = isRecord(value.pass) ? textOf(value.pass.until) : "";
	return {
		invited: value.invited.flatMap((entry) => parseInvite(entry) ?? []),
		pass: Number.isFinite(Date.parse(until)) ? { until } : null,
		server: parseView(value.server),
	};
}
