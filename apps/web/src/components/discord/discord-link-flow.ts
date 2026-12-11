// The Discord link page's steps, apart from React: what the page shows after
// it opens, after Link, after "This is not me" and after Unlink. Each step
// takes the API calls (discord-link-api.ts) as an argument, so the tests run
// every answer the API can give. The panel (discord-link-panel.tsx) holds the
// state; the view (discord-link-view.tsx) draws it.

import type {
	CurrentLink,
	LinkPreview,
	LinkRefusal,
	LinkResult,
} from "@/lib/discord-link";

export interface LinkNote {
	good: boolean;
	text: string;
}

export interface ReadyState {
	busy: boolean;
	current: CurrentLink | null;
	kind: "ready";
	note: LinkNote | null;
	/** The /link page's Discord user, waiting for Link. */
	offer: LinkPreview | null;
}

export type DiscordLinkState =
	| { kind: "loading" }
	/** The bot is off: the page answers the site's 404. */
	| { kind: "off" }
	/** Signed out; `hadCode` when the page came from /link. */
	| { hadCode: boolean; kind: "guest" }
	| { kind: "no-steam" }
	/** The link could not be read: nothing is shown as linked or not. */
	| { kind: "failed"; text: string }
	| ReadyState;

/** The API calls the page makes, as discord-link-api.ts makes them. */
export interface DiscordLinkCalls {
	confirmLink: (code: string) => Promise<LinkResult<CurrentLink>>;
	previewLink: (code: string) => Promise<LinkResult<LinkPreview>>;
	readCurrentLink: () => Promise<LinkResult<CurrentLink | null>>;
	removeLink: () => Promise<LinkResult<boolean>>;
}

export const DECLINED =
	"Nothing was linked. If someone else sent you this page, ignore it: only the person who ran /link should open it.";
export const UNLINKED_NOTE =
	"Your Discord account is no longer linked. Discord commands no longer act for this Steam account.";
export const NOTHING_TO_UNLINK =
	"No Discord account was linked to this Steam account.";

export function linkedNote(discordName: string): string {
	return `Linked to ${discordName}. /rank, /profile, /stats, /locker, /bars, /equip and /unequip in Discord now use this Steam account.`;
}

/** The whole page a refusal stands for, when it is not about the code. */
function refusedState(
	refusal: LinkRefusal,
	hadCode: boolean
): DiscordLinkState {
	switch (refusal.kind) {
		case "off":
			return { kind: "off" };
		case "guest":
			return { hadCode, kind: "guest" };
		case "no-steam":
			return { kind: "no-steam" };
		default:
			// Gone or failed: the page shows the answer's own words.
			return { kind: "failed", text: refusal.text };
	}
}

/** The page as it opens: the current link, and the code's Discord user. */
export async function openLinkPage(
	calls: DiscordLinkCalls,
	code: string | null
): Promise<DiscordLinkState> {
	const current = await calls.readCurrentLink();
	if (!current.ok) {
		return refusedState(current.refusal, code !== null);
	}
	const ready: ReadyState = {
		busy: false,
		current: current.data,
		kind: "ready",
		note: null,
		offer: null,
	};
	if (code === null) {
		return ready;
	}
	const preview = await calls.previewLink(code);
	if (preview.ok) {
		return { ...ready, offer: preview.data };
	}
	return preview.refusal.kind === "gone"
		? { ...ready, note: { good: false, text: preview.refusal.text } }
		: refusedState(preview.refusal, true);
}

/** Link pressed: the code is used, once. */
export async function confirmOffer(
	calls: DiscordLinkCalls,
	code: string,
	state: ReadyState
): Promise<DiscordLinkState> {
	const result = await calls.confirmLink(code);
	if (result.ok) {
		return {
			...state,
			busy: false,
			current: result.data,
			note: { good: true, text: linkedNote(result.data.discordName) },
			offer: null,
		};
	}
	return result.refusal.kind === "gone"
		? {
				...state,
				busy: false,
				note: { good: false, text: result.refusal.text },
				offer: null,
			}
		: refusedState(result.refusal, true);
}

/** "This is not me": the offer goes, nothing is sent. */
export function declineOffer(state: ReadyState): ReadyState {
	return {
		...state,
		busy: false,
		note: { good: true, text: DECLINED },
		offer: null,
	};
}

/** Unlink pressed: the signed-in Steam account's link is removed. */
export async function unlinkCurrent(
	calls: DiscordLinkCalls,
	state: ReadyState
): Promise<DiscordLinkState> {
	const result = await calls.removeLink();
	if (!result.ok) {
		return refusedState(result.refusal, false);
	}
	return {
		...state,
		busy: false,
		current: null,
		note: { good: true, text: result.data ? UNLINKED_NOTE : NOTHING_TO_UNLINK },
	};
}
