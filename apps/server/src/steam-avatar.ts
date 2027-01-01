// Which pictures of a merc the API passes on: the ones Steam serves.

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
