// Server code only: is the Discord link page open? The API's link routes
// answer 404 while the Renown Discord app's values are unset, and 401 to a
// guest once they are set. So a read with no session tells the two apart:
// only a 401 opens /account/discord. Anything else (404, an error, no API, no
// answer in time) keeps the page on the site's 404, so the page never offers
// a link the bot cannot make.

import { DISCORD_LINK_PATH } from "./discord-link";
import { apiBase } from "./server-api";

const TIMEOUT_MS = 2500;

export type GateFetch = (input: URL, init: RequestInit) => Promise<Response>;

export async function discordLinkOpen(
	fetchApi: GateFetch = (input, init) => fetch(input, init)
): Promise<boolean> {
	const base = apiBase();
	if (!base) {
		return false;
	}
	try {
		const response = await fetchApi(new URL(DISCORD_LINK_PATH, base), {
			cache: "no-store",
			// No cookie: the answer must not depend on who asks.
			credentials: "omit",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		return response.status === 401;
	} catch {
		return false;
	}
}
