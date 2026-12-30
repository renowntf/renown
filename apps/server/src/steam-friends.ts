import { env } from "@renown/env/server";
import type { FriendsProblem, SteamFriendStatus } from "@renown/game-data";
import { z } from "zod";

import { within } from "./lib/within";
import {
	keepSteamNames,
	readKeptSteamNames,
	STEAM_NAME_KEEP_MS,
} from "./steam-name-store";

// A player's Steam friends, from Steam's Web API. Renown asks Steam only for
// the signed-in player, keeps the answer in memory for a few minutes and
// never stores it. The one thing kept in the database is the public name and
// picture of a merc on a public board (steam-name-store.ts). The Web API key
// stays on the server: it is in no log and in no answer.

const STEAM_API = "https://api.steampowered.com";
const STEAM_ID = /^[0-9]{17}$/;
/** Steam answers within this time or the list counts as unavailable. */
const TIMEOUT_MS = 6000;
/** A friends list is read again after this long. */
const FRIENDS_TTL_MS = 300_000;
/** A page that only shows friends shows a list this old while it is read again. */
const SHOWN_FRIENDS_TTL_MS = 21_600_000;
/** A failed read is tried again after this long. */
const PROBLEM_TTL_MS = 30_000;
/** A friend's name, picture and status are read again after this long. */
const SUMMARY_TTL_MS = 120_000;
/** A board shows a name this old while it is read again. */
const BOARD_SUMMARY_TTL_MS = STEAM_NAME_KEEP_MS;
/** Steam takes this many ids in one GetPlayerSummaries call. */
const SUMMARY_BATCH = 100;
/** Above this many remembered entries the old ones are dropped. */
const MEMORY = 5000;

/** The hosts Steam serves avatars from. No other picture is passed on. */
const AVATAR_HOSTS = new Set([
	"avatars.akamai.steamstatic.com",
	"avatars.cloudflare.steamstatic.com",
	"avatars.fastly.steamstatic.com",
	"avatars.steamstatic.com",
	"steamcdn-a.akamaihd.net",
]);

/** A Steam avatar address, or null for anything else. */
export function steamAvatar(value: unknown): string | null {
	if (typeof value !== "string" || value.length > 512 || !URL.canParse(value)) {
		return null;
	}
	const url = new URL(value);
	return url.protocol === "https:" && AVATAR_HOSTS.has(url.hostname)
		? url.toString()
		: null;
}

export type FriendIds =
	| { ids: readonly string[]; problem: null }
	| { ids: readonly []; problem: FriendsProblem };

export type FriendSummary = {
	displayName: string;
	image: string | null;
	status: SteamFriendStatus;
	steamId: string;
};

const friendListSchema = z.object({
	friendslist: z.object({
		friends: z.array(z.object({ steamid: z.string() })).max(5000),
	}),
});

const summariesSchema = z.object({
	response: z.object({
		players: z
			.array(
				z.object({
					avatarmedium: z.string().optional(),
					gameid: z.string().optional(),
					personaname: z.string().optional(),
					personastate: z.number().optional(),
					steamid: z.string(),
				})
			)
			.max(SUMMARY_BATCH),
	}),
});

const friendsOf = new Map<string, { at: number; value: FriendIds }>();
/** The last list Steam gave per player, for readShownFriendIds. */
const lastListOf = new Map<string, { at: number; value: FriendIds }>();
/** Players whose list is being read again behind an answer. */
const relisting = new Set<string>();
const summaryOf = new Map<string, { at: number; value: FriendSummary }>();
/** Accounts Steam answered nothing about, and when. */
const unknownAt = new Map<string, { at: number; value: null }>();
/** Accounts Steam did not answer about, because the call failed, and when. */
const failedAt = new Map<string, { at: number; value: null }>();
/** Accounts being read again behind a board that is already out. */
const refreshing = new Set<string>();
/** Accounts a board waits for now: the next board waits for the same read. */
const asking = new Map<string, Promise<ReadonlyMap<string, FriendSummary>>>();

/** A clock that was set back must not make an old answer look new. */
function isFresh(age: number, ttl: number): boolean {
	return age >= 0 && age < ttl;
}

function forget<Value>(memory: Map<string, { at: number; value: Value }>) {
	if (memory.size < MEMORY) {
		return;
	}
	// Maps keep the order of insertion, so the first half is the older half.
	let drop = memory.size / 2;
	for (const key of memory.keys()) {
		if (drop-- <= 0) {
			break;
		}
		memory.delete(key);
	}
}

/**
 * One call to Steam. The address holds the Web API key, so a failure is
 * reported as a status only and the address is never part of an error.
 */
async function askSteam(
	path: string,
	query: Record<string, string>
): Promise<{ body: unknown; status: number }> {
	const url = new URL(path, STEAM_API);
	for (const [key, value] of Object.entries(query)) {
		url.searchParams.set(key, value);
	}
	try {
		const response = await fetch(url, {
			headers: { Accept: "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) {
			return { body: null, status: response.status };
		}
		return { body: await response.json(), status: response.status };
	} catch {
		return { body: null, status: 0 };
	}
}

/**
 * The Steam ids of a player's friends. Steam shows them only when the
 * player's friends list is public.
 */
export async function readFriendIds(
	steamId: string,
	now: number
): Promise<FriendIds> {
	const key = env.STEAM_API_KEY;
	if (!(key && STEAM_ID.test(steamId))) {
		return { ids: [], problem: "off" };
	}
	const known = friendsOf.get(steamId);
	if (
		known &&
		isFresh(
			now - known.at,
			known.value.problem ? PROBLEM_TTL_MS : FRIENDS_TTL_MS
		)
	) {
		return known.value;
	}
	const answer = await askSteam("/ISteamUser/GetFriendList/v0001/", {
		key,
		relationship: "friend",
		steamid: steamId,
	});
	let value: FriendIds;
	const parsed = friendListSchema.safeParse(answer.body);
	if (answer.status === 401 || answer.status === 403) {
		// Steam answers 401 for a friends list that is not public.
		value = { ids: [], problem: "private" };
	} else if (parsed.success) {
		value = {
			ids: [
				...new Set(
					parsed.data.friendslist.friends
						.map((friend) => friend.steamid)
						.filter((id) => STEAM_ID.test(id) && id !== steamId)
				),
			],
			problem: null,
		};
	} else {
		value = { ids: [], problem: "unavailable" };
	}
	forget(friendsOf);
	friendsOf.set(steamId, { at: now, value });
	if (value.problem === null) {
		forget(lastListOf);
		lastListOf.set(steamId, { at: now, value });
	} else if (value.problem === "private") {
		lastListOf.delete(steamId);
	}
	return value;
}

/**
 * readFriendIds for a page that only shows friends: a list read a while ago
 * is shown as it is and read again behind the answer. What a player may do
 * with a friend is always decided with readFriendIds.
 */
export async function readShownFriendIds(
	steamId: string,
	now: number
): Promise<FriendIds> {
	const last = lastListOf.get(steamId);
	if (!(last && isFresh(now - last.at, SHOWN_FRIENDS_TTL_MS))) {
		return await readFriendIds(steamId, now);
	}
	if (!(isFresh(now - last.at, FRIENDS_TTL_MS) || relisting.has(steamId))) {
		relisting.add(steamId);
		void readFriendIds(steamId, now)
			.catch(() => undefined)
			.finally(() => relisting.delete(steamId));
	}
	return last.value;
}

function statusOf(state: number | undefined, gameId: string | undefined) {
	// 440 is Team Fortress 2.
	if (gameId === "440") {
		return "in_tf2" as const;
	}
	if (state === 1 || state === 5 || state === 6) {
		return "online" as const;
	}
	return state === 2 || state === 3 || state === 4
		? ("away" as const)
		: ("offline" as const);
}

/**
 * Name, picture and status of up to 100 Steam accounts. An account Steam
 * says nothing about is left out.
 */
export async function readSummaries(
	steamIds: readonly string[],
	now: number
): Promise<ReadonlyMap<string, FriendSummary>> {
	const key = env.STEAM_API_KEY;
	const wanted = steamIds
		.filter((id) => STEAM_ID.test(id))
		.slice(0, SUMMARY_BATCH);
	const found = new Map<string, FriendSummary>();
	const missing: string[] = [];
	for (const id of wanted) {
		const known = summaryOf.get(id);
		if (known && isFresh(now - known.at, SUMMARY_TTL_MS)) {
			found.set(id, known.value);
		} else {
			missing.push(id);
		}
	}
	if (!key || missing.length === 0) {
		return found;
	}
	const answer = await askSteam("/ISteamUser/GetPlayerSummaries/v0002/", {
		key,
		steamids: missing.join(","),
	});
	const parsed = summariesSchema.safeParse(answer.body);
	if (!parsed.success) {
		forget(failedAt);
		for (const id of missing) {
			failedAt.set(id, { at: now, value: null });
		}
		return found;
	}
	forget(summaryOf);
	for (const player of parsed.data.response.players) {
		if (!missing.includes(player.steamid)) {
			continue;
		}
		const value: FriendSummary = {
			displayName:
				(player.personaname ?? "").trim().slice(0, 64) ||
				`Steam ${player.steamid.slice(-6)}`,
			image: steamAvatar(player.avatarmedium),
			status: statusOf(player.personastate, player.gameid),
			steamId: player.steamid,
		};
		summaryOf.set(player.steamid, { at: now, value });
		found.set(player.steamid, value);
	}
	forget(unknownAt);
	for (const id of missing) {
		if (!found.has(id)) {
			unknownAt.set(id, { at: now, value: null });
		}
	}
	return found;
}

/** readSummaries for mercs on a board: their names are kept as well. */
async function readAndKeep(
	steamIds: readonly string[],
	now: number
): Promise<ReadonlyMap<string, FriendSummary>> {
	const read = await readSummaries(steamIds, now);
	keepSteamNames(
		[...read.values()].map((summary) => ({
			_id: summary.steamId,
			at: new Date(summaryOf.get(summary.steamId)?.at ?? now),
			image: summary.image,
			name: summary.displayName,
		}))
	);
	return read;
}

/** Mercs not in memory: from the database, and only the rest from Steam. */
async function lookUp(
	steamIds: readonly string[],
	now: number
): Promise<ReadonlyMap<string, FriendSummary>> {
	const kept = new Map<string, FriendSummary>();
	for (const row of await readKeptSteamNames(steamIds, now)) {
		const value: FriendSummary = {
			displayName: row.name,
			image: steamAvatar(row.image),
			status: "offline",
			steamId: row._id,
		};
		kept.set(row._id, value);
		if (!summaryOf.has(row._id)) {
			// Never new here: whoever shows a status still asks Steam for it.
			const at = Math.min(row.at.getTime(), now - SUMMARY_TTL_MS);
			summaryOf.set(row._id, { at, value });
		}
	}
	const unread = steamIds.filter((id) => !kept.has(id));
	return unread.length > 0
		? new Map([...kept, ...(await readAndKeep(unread, now))])
		: kept;
}

/** lookUp, with one read for all the boards that wait for a merc at once. */
async function lookUpTogether(
	steamIds: readonly string[],
	now: number
): Promise<ReadonlyMap<string, FriendSummary>> {
	const fresh = steamIds.filter((id) => !asking.has(id));
	if (fresh.length > 0) {
		const read = lookUp(fresh, now).finally(() => {
			for (const id of fresh) {
				asking.delete(id);
			}
		});
		for (const id of fresh) {
			asking.set(id, read);
		}
	}
	const reads = new Set(steamIds.flatMap((id) => asking.get(id) ?? []));
	const answers = await Promise.all(reads);
	return new Map(answers.flatMap((answer) => [...answer]));
}

/**
 * readSummaries for a public board, which shows names and pictures and no
 * status: it does not wait for Steam for a merc whose name is known, in
 * memory or in the database. One read a while ago is shown as it is and read
 * again behind the answer; only a merc never read is waited for. An account
 * Steam says nothing about, or a call that failed, is not tried again at
 * once. A page with a name of its own to show gives `waitMs`: a merc Steam
 * did not name by then is left out, and the next read has them.
 */
export async function readBoardSummaries(
	steamIds: readonly string[],
	now: number,
	waitMs?: number
): Promise<ReadonlyMap<string, FriendSummary>> {
	const found = new Map<string, FriendSummary>();
	const missing: string[] = [];
	const old: string[] = [];
	for (const id of steamIds) {
		const known = summaryOf.get(id);
		const failed = failedAt.get(id);
		const hasFailed = failed && isFresh(now - failed.at, PROBLEM_TTL_MS);
		if (known && isFresh(now - known.at, BOARD_SUMMARY_TTL_MS)) {
			found.set(id, known.value);
			const isNew = isFresh(now - known.at, SUMMARY_TTL_MS);
			if (!(isNew || hasFailed || refreshing.has(id))) {
				old.push(id);
			}
			continue;
		}
		const unknown = unknownAt.get(id);
		const isUnknown = unknown && isFresh(now - unknown.at, SUMMARY_TTL_MS);
		if (!(hasFailed || isUnknown)) {
			missing.push(id);
		}
	}
	refreshBehind(old.slice(0, SUMMARY_BATCH), now);
	if (missing.length > 0) {
		const asked = lookUpTogether(missing, now);
		const read = await (waitMs ? within(asked, waitMs) : asked);
		for (const id of missing) {
			// Too late: the ones the database knew are in memory by now.
			const kept = summaryOf.get(id);
			const isKept = kept && isFresh(now - kept.at, BOARD_SUMMARY_TTL_MS);
			const summary = read?.get(id) ?? (isKept ? kept.value : null);
			if (summary) {
				found.set(id, summary);
			}
		}
	}
	return found;
}

/** Reads these accounts again without anyone waiting for it. */
function refreshBehind(steamIds: readonly string[], now: number): void {
	if (steamIds.length === 0) {
		return;
	}
	for (const id of steamIds) {
		refreshing.add(id);
	}
	void readAndKeep(steamIds, now)
		.catch(() => undefined)
		.finally(() => {
			for (const id of steamIds) {
				refreshing.delete(id);
			}
		});
}

const countriesSchema = z.object({
	response: z.object({
		players: z
			.array(
				z.object({
					loccountrycode: z.string().max(8).optional(),
					steamid: z.string(),
				})
			)
			.max(SUMMARY_BATCH),
	}),
});

/**
 * The country on up to 100 Steam profiles, for the country leaderboards
 * (country-store.ts): the 2-letter code as the merc set it on Steam, or null
 * when they set none. Null for the whole answer when Steam could not be
 * asked, so nothing kept is overwritten. Nothing else of the profile is kept.
 */
export async function readSteamCountries(
	steamIds: readonly string[]
): Promise<ReadonlyMap<string, string | null> | null> {
	const key = env.STEAM_API_KEY;
	const wanted = steamIds
		.filter((id) => STEAM_ID.test(id))
		.slice(0, SUMMARY_BATCH);
	if (!key || wanted.length === 0) {
		return null;
	}
	const answer = await askSteam("/ISteamUser/GetPlayerSummaries/v0002/", {
		key,
		steamids: wanted.join(","),
	});
	const parsed = countriesSchema.safeParse(answer.body);
	if (!parsed.success) {
		return null;
	}
	const found = new Map<string, string | null>(wanted.map((id) => [id, null]));
	for (const player of parsed.data.response.players) {
		if (found.has(player.steamid)) {
			const code = (player.loccountrycode ?? "").trim().toUpperCase();
			found.set(player.steamid, /^[A-Z]{2}$/.test(code) ? code : null);
		}
	}
	return found;
}

/** Forgets everything read from Steam. For tests. */
export function forgetSteamFriends(): void {
	friendsOf.clear();
	lastListOf.clear();
	relisting.clear();
	summaryOf.clear();
	unknownAt.clear();
	failedAt.clear();
	refreshing.clear();
	asking.clear();
}
