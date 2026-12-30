// The Discord link page's steps, apart from React: what the page shows after
// it opens, after Link, while it waits for Discord, after "This is not me"
// and after Unlink. Each step takes the API calls (discord-link-api.ts) as an
// argument, so the tests run every answer the API can give. The panel
// (discord-link-panel.tsx) holds the state; the view (discord-link-view.tsx)
// draws it.
//
// Link on this page links nothing. It tells the Discord user who ran /link
// which Steam account asked; they finish the link in Discord. The page then
// waits and shows the link once it is made.

import {
	type CurrentLink,
	discordLabel,
	type LinkPreview,
	type LinkRefusal,
	type LinkResult,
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
	/** Link was pressed: the Discord user whose answer the page waits for. */
	waiting: LinkPreview | null;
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

/**
 * True while the page still has a use for its code. A call that failed
 * settled nothing, so Try again and a reload go on with the same code.
 */
export function keepsCode(state: DiscordLinkState): boolean {
	return (
		state.kind === "failed" ||
		(state.kind === "ready" && (state.offer ?? state.waiting) !== null)
	);
}

/** The API calls the page makes, as discord-link-api.ts makes them. */
export interface DiscordLinkCalls {
	askLink: (code: string) => Promise<LinkResult<LinkPreview>>;
	previewLink: (code: string) => Promise<LinkResult<LinkPreview>>;
	readCurrentLink: () => Promise<LinkResult<CurrentLink | null>>;
	removeLink: () => Promise<LinkResult<boolean>>;
}

export const DECLINED =
	"Nothing was linked. If someone else sent you this page, ignore it: only the person who ran /link should open it.";
export const NOT_FINISHED =
	"Nothing was linked: the link was not finished in Discord. Run /link in Discord again.";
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

/** Where a preview puts the page: the offer, or the wait once Link was pressed. */
function withPreview(state: ReadyState, preview: LinkPreview): ReadyState {
	return preview.askedByYou
		? { ...state, busy: false, note: null, offer: null, waiting: preview }
		: { ...state, busy: false, offer: preview, waiting: null };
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
		waiting: null,
	};
	if (code === null) {
		return ready;
	}
	const preview = await calls.previewLink(code);
	if (preview.ok) {
		return withPreview(ready, preview.data);
	}
	return preview.refusal.kind === "gone"
		? { ...ready, note: { good: false, text: preview.refusal.text } }
		: refusedState(preview.refusal, true);
}

/** Link pressed: the Discord user is told who asked. Nothing is linked yet. */
export async function askOffer(
	calls: DiscordLinkCalls,
	code: string,
	state: ReadyState
): Promise<DiscordLinkState> {
	const result = await calls.askLink(code);
	if (result.ok) {
		return withPreview(state, { ...result.data, askedByYou: true });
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

/** True when the link read now is one made since the page last read it. */
function isNewLink(before: CurrentLink | null, now: CurrentLink): boolean {
	return (
		!before ||
		before.discordName !== now.discordName ||
		before.linkedAt.getTime() !== now.linkedAt.getTime()
	);
}

/**
 * One look while the page waits for Discord: still waiting (the same state),
 * linked, or ended with nothing linked. A read that fails leaves the page
 * waiting, so a dropped connection does not end it.
 */
export async function checkWaiting(
	calls: DiscordLinkCalls,
	code: string,
	state: ReadyState
): Promise<DiscordLinkState> {
	if (!state.waiting) {
		return state;
	}
	const preview = await calls.previewLink(code);
	if (preview.ok) {
		return state;
	}
	if (preview.refusal.kind === "failed") {
		return state;
	}
	if (preview.refusal.kind !== "gone") {
		return refusedState(preview.refusal, true);
	}
	// The code is spent or dropped: the link now says which.
	const current = await calls.readCurrentLink();
	if (!current.ok) {
		return current.refusal.kind === "failed"
			? state
			: refusedState(current.refusal, false);
	}
	const linked = current.data;
	return linked && isNewLink(state.current, linked)
		? {
				...state,
				current: linked,
				note: { good: true, text: linkedNote(discordLabel(linked)) },
				waiting: null,
			}
		: {
				...state,
				current: linked,
				note: { good: false, text: NOT_FINISHED },
				waiting: null,
			};
}

/** "This is not me": the offer goes, nothing is sent. */
export function declineOffer(state: ReadyState): ReadyState {
	return {
		...state,
		busy: false,
		note: { good: true, text: DECLINED },
		offer: null,
		waiting: null,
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
