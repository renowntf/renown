import { z } from "zod";

// A Steam vanity name (steamcommunity.com/id/<name>) to its SteamID64, from
// Steam's ResolveVanityURL. Needs the API's STEAM_API_KEY; without it every
// name is "not found". The key is in the address only: never in a log, an
// error or an answer. Answers are kept in memory for a while.

const STEAM_API = "https://api.steampowered.com";
/** Discord takes an answer for 3 seconds; the command reads more after this. */
const TIMEOUT_MS = 1500;
const TTL_MS = 600_000;
const MEMORY = 2000;

const answerSchema = z.object({
	response: z.object({
		steamid: z.string().regex(/^[0-9]{17}$/).optional(),
		success: z.number(),
	}),
});

const known = new Map<string, { at: number; steamId: string | null }>();

export type VanityFetch = (url: URL) => Promise<Response>;

export async function resolveSteamVanity(
	name: string,
	key: string | undefined,
	now: number,
	fetcher: VanityFetch = (url) =>
		fetch(url, {
			headers: { Accept: "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		})
): Promise<string | null> {
	if (!(key && /^[A-Za-z0-9_-]{2,32}$/.test(name))) {
		return null;
	}
	const cacheKey = name.toLowerCase();
	const cached = known.get(cacheKey);
	if (cached && now - cached.at >= 0 && now - cached.at < TTL_MS) {
		return cached.steamId;
	}
	const url = new URL("/ISteamUser/ResolveVanityURL/v0001/", STEAM_API);
	url.searchParams.set("key", key);
	url.searchParams.set("vanityurl", name);
	let steamId: string | null = null;
	try {
		const response = await fetcher(url);
		if (!response.ok) {
			// A failure is not remembered: the next call asks again.
			return null;
		}
		const parsed = answerSchema.safeParse(await response.json());
		steamId =
			parsed.success && parsed.data.response.success === 1
				? (parsed.data.response.steamid ?? null)
				: null;
	} catch {
		return null;
	}
	if (known.size >= MEMORY) {
		known.clear();
	}
	known.set(cacheKey, { at: now, steamId });
	return steamId;
}

/** Forgets every remembered name. For tests. */
export function forgetSteamVanity(): void {
	known.clear();
}
