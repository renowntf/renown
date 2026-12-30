import { FREELANCE_TOKEN_KEYS, TOKEN_TIERS } from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerProgress } from "./domain";
import { insertOnce } from "./lib/mongo-once";
import { addCounts } from "./progress-reads";
import {
	MAKEGOOD_262,
	type StoredTokenGrant,
	TOKEN_GRANTS,
	tokenGrantId,
} from "./token-grants-model";
import { steamId64 } from "./trace/trace-model";

// Who gets one Freelance token for the tokens lost before the #262 fix
// (#269), and the grant itself. Run by hand: tools/grant-token-makegood.ts.
//
// The rule, on the records the #262 backfill used (every game server's saved
// cookies and drop history, and the website's progress rows): a merc is
// affected when they picked up more tokens before the fix than the tokens
// saved for them are worth. A saved count of 0 is the usual case. A crafted
// token is worth the Freelance tokens it took, so crafting is no loss.

/** When the fixed build went live on the game server. */
export const LOST_TOKENS_FIXED_AT = new Date("2026-12-18T04:41:00Z");

/** A saved cookie, as SourceMod keeps it. */
export interface SavedCookie {
	name: string;
	/** The merc, usually as `STEAM_0:1:234`. */
	player: string;
	value: string;
}

/** How many tokens a merc picked up on a game server before the fix. */
export interface PickedUpTokens {
	steamId: string;
	tokens: number;
}

/** One game server's saved records. */
export interface ServerRecords {
	cookies: readonly SavedCookie[];
	pickedUp: readonly PickedUpTokens[];
}

export interface MakegoodPlan {
	/** The Steam IDs that get the grant. */
	affected: string[];
	/** Mercs who picked up a token before the fix. */
	checked: number;
	/**
	 * Mercs who hold fewer tokens than they picked up, which crafting can
	 * explain. They get nothing.
	 */
	crafted: number;
}

const TOKEN_COOKIE = /^renown_(class|weapon)_token_([a-z]+)(?:_([a-z]+))?$/;

/**
 * The inventory key a token cookie counts, or null for any other cookie.
 * SourceMod cut the names to 29 characters, so a tier may be only its first
 * letters. All four Secondary tiers shared one cookie with no tier left in
 * its name; as in the plugin, it counts as Freelance.
 */
export function tokenKeyOfCookie(name: string): string | null {
	const [, kind, slot, cut] = TOKEN_COOKIE.exec(name) ?? [];
	const identity = slot === "sec" ? "secondary" : slot;
	if (!FREELANCE_TOKEN_KEYS.includes(`${kind}:freelance:${identity}`)) {
		return null;
	}
	if (!cut) {
		return identity === "secondary" ? "weapon:freelance:secondary" : null;
	}
	const tier = TOKEN_TIERS.find((entry) => entry.id.startsWith(cut));
	return tier ? `${kind}:${tier.id}:${identity}` : null;
}

/** What one token of each tier took in Freelance tokens: 1, 20, 200, 1000. */
const TIER_WORTH: ReadonlyMap<string, number> = (() => {
	const worth = new Map<string, number>();
	for (const tier of TOKEN_TIERS) {
		const source = tier.inputTier ? (worth.get(tier.inputTier) ?? 1) : 1;
		worth.set(tier.id, Math.max(1, tier.inputCount) * source);
	}
	return worth;
})();

type Counts = Record<string, number>;

function countsOf(held: Map<string, Counts>, steamId: string): Counts {
	const counts = held.get(steamId) ?? {};
	held.set(steamId, counts);
	return counts;
}

/** The tokens saved for one merc. Of each kind the larger of what the game
 *  servers and the website held: both can hold the same tokens. */
function savedTokens(
	onServers: Counts,
	onSite: Counts
): { count: number; worth: number } {
	let count = 0;
	let worth = 0;
	const keys = new Set([...Object.keys(onServers), ...Object.keys(onSite)]);
	for (const key of keys) {
		const saved = Math.max(onServers[key] ?? 0, onSite[key] ?? 0);
		count += saved;
		worth += saved * (TIER_WORTH.get(key.split(":")[1] ?? "") ?? 1);
	}
	return { count, worth };
}

/** Finds who lost tokens. Reads only what it is given. */
export function planMakegood(
	servers: readonly ServerRecords[],
	siteRows: readonly Pick<StoredServerProgress, "inventory" | "steamId">[]
): MakegoodPlan {
	const pickedUp = new Map<string, number>();
	const onServers = new Map<string, Counts>();
	const onSite = new Map<string, Counts>();
	for (const server of servers) {
		for (const { steamId, tokens } of server.pickedUp) {
			pickedUp.set(steamId, (pickedUp.get(steamId) ?? 0) + tokens);
		}
		for (const { name, player, value } of server.cookies) {
			const key = tokenKeyOfCookie(name);
			const steamId = steamId64(player);
			if (key && steamId) {
				addCounts(countsOf(onServers, steamId), { [key]: Number(value) });
			}
		}
	}
	for (const { inventory, steamId } of siteRows) {
		addCounts(countsOf(onSite, steamId), inventory?.tokens);
	}
	const plan: MakegoodPlan = { affected: [], checked: 0, crafted: 0 };
	for (const [steamId, tokens] of pickedUp) {
		if (!steamId64(steamId) || tokens <= 0) {
			continue;
		}
		plan.checked += 1;
		const saved = savedTokens(
			onServers.get(steamId) ?? {},
			onSite.get(steamId) ?? {}
		);
		if (tokens > saved.worth) {
			plan.affected.push(steamId);
		} else if (tokens > saved.count) {
			plan.crafted += 1;
		}
	}
	plan.affected.sort();
	return plan;
}

/** What the affected mercs' rows were before the grant. */
export interface MakegoodBackup {
	grants: StoredTokenGrant[];
	progress: StoredServerProgress[];
}

/** How many of these mercs have the grant already. */
export async function countMakegoodGrants(
	db: Db,
	steamIds: readonly string[]
): Promise<number> {
	const grants = await db
		.collection<StoredTokenGrant>(TOKEN_GRANTS)
		.find({ grantId: MAKEGOOD_262, steamId: { $in: [...steamIds] } })
		.toArray();
	return grants.length;
}

/**
 * Gives each of these mercs the grant, once: who has it already keeps it as
 * it is, picked or not. `keep` saves their rows first; when it throws,
 * nothing is written. Answers how many are new.
 */
export async function grantMakegood(
	db: Db,
	steamIds: readonly string[],
	now: Date,
	keep: (backup: MakegoodBackup) => Promise<void>
): Promise<number> {
	const grants = db.collection<StoredTokenGrant>(TOKEN_GRANTS);
	const who = { steamId: { $in: [...steamIds] } };
	await keep({
		grants: await grants.find(who).toArray(),
		progress: await db
			.collection<StoredServerProgress>("renown_server_progress")
			.find(who)
			.toArray(),
	});
	let given = 0;
	for (const steamId of steamIds) {
		const isNew = await insertOnce(
			grants,
			tokenGrantId(steamId, MAKEGOOD_262),
			{
				announcedAt: null,
				announcedBy: null,
				claimedAt: null,
				createdAt: now,
				grantId: MAKEGOOD_262,
				steamId,
				token: null,
			}
		);
		given += isNew ? 1 : 0;
	}
	return given;
}
