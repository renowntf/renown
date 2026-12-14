// The account page's linked GitHub and Discord accounts: what the API sends
// (GET /api/renown/account/links), and the words for the answer of a link
// round trip. Linking runs in Better Auth and comes back to
// /account?linked=<provider>, with `error=<code>` added when it failed.

export const ACCOUNT_LINKS_PATH = "/api/renown/account/links";

export const LINK_PROVIDERS = ["github", "discord"] as const;
export type LinkProvider = (typeof LINK_PROVIDERS)[number];

export const PROVIDER_NAMES: Record<LinkProvider, string> = {
	discord: "Discord",
	github: "GitHub",
};

export interface LinkedAccounts {
	discord: { name: string } | null;
	/** Renown's Discord app is on, so /link in Discord can link it. */
	discordBot: boolean;
	github: { contributor: boolean; login: string } | null;
	/** Which providers a Link button may start. */
	linkable: Record<LinkProvider, boolean>;
	steam: boolean;
}

/** A merc's linked names as the public profile shows them. */
export interface PublicLinks {
	discord: { name: string } | null;
	github: { contributor: boolean; login: string } | null;
}

export function isLinkProvider(value: unknown): value is LinkProvider {
	return value === "github" || value === "discord";
}

function record(value: unknown): Record<string, unknown> | null {
	return value && typeof value === "object"
		? (value as Record<string, unknown>)
		: null;
}

function cleanName(value: unknown): string | null {
	return typeof value === "string" && value.trim() && value.length <= 64
		? value.trim()
		: null;
}

/** The public part: a GitHub login and a Discord name, or null for each. */
export function parsePublicLinks(value: unknown): PublicLinks {
	const body = record(value);
	const github = record(body?.github);
	const discord = record(body?.discord);
	const login = cleanName(github?.login);
	const name = cleanName(discord?.name);
	return {
		discord: name ? { name } : null,
		github: login
			? { contributor: github?.contributor === true, login }
			: null,
	};
}

export function parseLinkedAccounts(value: unknown): LinkedAccounts | null {
	const body = record(value);
	if (!body || typeof body.steam !== "boolean") {
		return null;
	}
	const linkable = record(body.linkable);
	return {
		...parsePublicLinks(body),
		discordBot: body.discordBot === true,
		linkable: {
			discord: linkable?.discord === true,
			github: linkable?.github === true,
		},
		steam: body.steam,
	};
}

/** The rows the page shows: a linked account, or one a Link button can
 *  start. Discord also shows while the bot can link it. Nothing else, so
 *  there is never a button that cannot work. */
export function shownProviders(links: LinkedAccounts): LinkProvider[] {
	return LINK_PROVIDERS.filter((provider) =>
		provider === "github"
			? links.github !== null || links.linkable.github
			: links.discord !== null || links.linkable.discord || links.discordBot
	);
}

export interface LinkNote {
	good: boolean;
	text: string;
}

/** The words for `?linked=<provider>` and its `error`, or null. */
export function linkOutcomeNote(
	linked: string | null,
	error: string | null
): LinkNote | null {
	if (!isLinkProvider(linked)) {
		return null;
	}
	const name = PROVIDER_NAMES[linked];
	if (!error) {
		return { good: true, text: `${name} is linked to your account.` };
	}
	if (error === "access_denied") {
		return { good: false, text: `Linking ${name} was cancelled.` };
	}
	if (error === "account_already_linked_to_different_user") {
		return {
			good: false,
			text: `That ${name} account is linked to another Renown account.`,
		};
	}
	return { good: false, text: `${name} did not link. Try again.` };
}
