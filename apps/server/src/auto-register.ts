import { auth } from "@renown/auth";
import {
	registerSteamPlayer,
	type SteamAccounts,
} from "@renown/auth/lib/steam-user";
import type { Db } from "mongodb";

import { ENLISTMENTS, enlistIn, type StoredEnlistment } from "./enlistment";

// Every merc who joins a Renown game server is registered at once: the site
// account a first Steam sign-in on renown.tf would make, and a place on the
// enlistment list. Nobody has to visit the site before playing, and signing
// in there later finds the same account, progress and recruit number.

/**
 * A real Steam account's SteamID64, never a bot or a LAN ID. Accounts from
 * number 2,039,734,272 on start with 7656120.
 */
const STEAM_ID64 = /^76561(?:19|20)\d{10}$/;
/** Mercs registered since the API started, so a rejoin costs no read. */
const MEMORY = 5000;
const registered = new Set<string>();
const pending = new Map<string, Promise<void>>();
const background = new Set<Promise<unknown>>();

/** The site account of a Steam ID, made when it has none; null when off. */
export type SteamRegistrar = (
	steamId: string
) => Promise<{ id: string; name: string } | null>;

async function registerWithAuth(steamId: string) {
	// Better Auth's own accounts, so hooks run as on a sign-in.
	const context = await (
		auth as { $context?: Promise<{ internalAdapter?: SteamAccounts }> }
	).$context;
	if (!context?.internalAdapter) {
		return null;
	}
	const { user } = await registerSteamPlayer(context.internalAdapter, steamId);
	return { id: user.id, name: user.name };
}

let registrar: SteamRegistrar = registerWithAuth;

/** Tests: stands in for the site's accounts (null puts the real ones back). */
export function useSteamRegistrar(next: SteamRegistrar | null): void {
	registrar = next ?? registerWithAuth;
	registered.clear();
}

/** Tests: waits for the registrations started so far. */
export async function settleRegistrations(): Promise<void> {
	await Promise.allSettled([...background]);
}

/**
 * A merc joined a Renown game server, or synced from one: their account and
 * enlistment are made in the background when they have none. Returns at
 * once; a failure is tried again on their next join or sync.
 */
export function noteMercRegistered(db: Db, steamId: string, now: number): void {
	if (!STEAM_ID64.test(steamId) || registered.has(steamId)) {
		return;
	}
	if (pending.has(steamId)) {
		return;
	}
	const job = (async () => {
		const account = await registrar(steamId);
		if (!account) {
			return;
		}
		const listed = await db
			.collection<StoredEnlistment>(ENLISTMENTS)
			.findOne({ _id: account.id }, { projection: { _id: 1 } });
		if (!listed) {
			await enlistIn(
				db,
				{ name: account.name, steamId, userId: account.id },
				{},
				new Date(now)
			);
		}
		if (registered.size >= MEMORY) {
			registered.clear();
		}
		registered.add(steamId);
	})()
		.catch(() => undefined)
		.finally(() => {
			pending.delete(steamId);
			background.delete(job);
		});
	pending.set(steamId, job);
	background.add(job);
}
