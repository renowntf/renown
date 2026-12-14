// The site's half of the Discord link (the API's routes/discord-link.ts). The
// bot's /link hands its caller /account/discord#<code>; this reads the code,
// and the API's answers, for the page. Nothing here trusts a typed Steam ID:
// the API takes the Steam account signed in to the site, and only with a
// code it signed itself. Link on the page links nothing: it tells Discord
// which Steam account asked, and the Discord user finishes the link there.

import { filledText, isoTime, isRecord } from "./api-read";

export const DISCORD_LINK_PATH = "/api/renown/discord/link";
export const DISCORD_LINK_PREVIEW_PATH = `${DISCORD_LINK_PATH}/preview`;

/** As the API makes it: 16 bytes and a signature, both base64url. */
const LINK_CODE = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/;

/** The code in the page's hash, or null when there is none to confirm. */
export function linkCodeFromHash(hash: string): string | null {
	const code = hash.startsWith("#") ? hash.slice(1) : hash;
	return LINK_CODE.test(code) ? code : null;
}

/** The Discord user a code would link, as the API previews it. */
export interface LinkPreview {
	/** This Steam account pressed Link: the Discord user's answer is awaited. */
	askedByYou: boolean;
	/** The Discord username (the @ name), when Discord gave one. */
	discordHandle: string | null;
	discordName: string;
	expiresAt: Date;
	/** The Discord user this Steam account is linked to now, if another. */
	replaces: string | null;
}

/** The Discord user the signed-in Steam account is linked to. */
export interface CurrentLink {
	discordHandle: string | null;
	discordName: string;
	linkedAt: Date;
}

/** A Discord account in full: the name, and the @ name when it is known. */
export function discordLabel(who: {
	discordHandle: string | null;
	discordName: string;
}): string {
	return who.discordHandle
		? `${who.discordName} (@${who.discordHandle})`
		: who.discordName;
}

function dateOf(value: unknown): Date | null {
	const time = isoTime(value);
	return time ? new Date(time) : null;
}

export function parseLinkPreview(body: unknown): LinkPreview | null {
	if (!isRecord(body)) {
		return null;
	}
	const discordName = filledText(body.discordName);
	const expiresAt = dateOf(body.expiresAt);
	if (!(discordName && expiresAt)) {
		return null;
	}
	return {
		askedByYou: body.askedByYou === true,
		discordHandle: filledText(body.discordHandle),
		discordName,
		expiresAt,
		replaces: filledText(body.replaces),
	};
}

function currentLinkOf(value: unknown): CurrentLink | null {
	if (!isRecord(value)) {
		return null;
	}
	const discordName = filledText(value.discordName);
	const linkedAt = dateOf(value.linkedAt);
	return discordName && linkedAt
		? { discordHandle: filledText(value.discordHandle), discordName, linkedAt }
		: null;
}

/**
 * The answer of GET (the link now): the link, null for none, or undefined
 * for an answer this page does not know.
 */
export function parseCurrentLink(
	body: unknown
): CurrentLink | null | undefined {
	if (!(isRecord(body) && "link" in body)) {
		return;
	}
	return body.link === null ? null : (currentLinkOf(body.link) ?? undefined);
}

/** Why the API said no, worded for the page. */
export type LinkRefusal =
	/** The bot is off: the page has nothing to offer. */
	| { kind: "off" }
	| { kind: "guest" }
	/** Signed in without Steam. */
	| { kind: "no-steam" }
	/** Used, ended, replaced by a newer /link, or another account's by now. */
	| { kind: "gone"; text: string }
	| { kind: "failed"; text: string };

/** One call's answer: what it read, or the refusal to show. */
export type LinkResult<T> =
	| { data: T; ok: true }
	| { ok: false; refusal: LinkRefusal };

export const OFFLINE =
	"Could not reach Renown. Check your connection and try again.";
export const GONE =
	"This link was already used or has ended. Run /link in Discord again.";

/** The refusal an answer that was not 200 stands for. */
export function linkRefusal(status: number, body: unknown): LinkRefusal {
	const said = isRecord(body) ? filledText(body.error) : null;
	switch (status) {
		case 401:
			return { kind: "guest" };
		case 404:
			return { kind: "off" };
		case 409:
			return { kind: "no-steam" };
		case 410:
			return { kind: "gone", text: said ?? GONE };
		default:
			return { kind: "failed", text: said ?? OFFLINE };
	}
}
