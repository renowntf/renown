// What the party hook hands the Play screen: whether parties can be used, the
// party answer, and every action on it.

import type {
	FriendsAnswer,
	PartyStatus,
	QueueSelection,
} from "@renown/game-data";

export type PartyAvailability =
	/** Not asked yet, or the session is still being checked. */
	| "loading"
	/** Signed out. */
	| "guest"
	/** Signed in with an account that has no Steam. */
	| "no-steam"
	| "ready"
	/** The API has no parties (an older API) or could not be reached. */
	| "unavailable";

/** The party sheet, opened to invite friends or to join with a code. */
export type PartyPanel = "friends" | "join" | null;

export type PartyTarget = { code: string } | { partyId: string };

export interface PartyFriends {
	answer: FriendsAnswer | null;
	/** Asks Steam again now, for the "try again" button. */
	reload: () => void;
	status: "error" | "idle" | "loading" | "ready";
}

export interface PartyState {
	/** Answers the invite link: join that party, or forget the link. A join
	 * that is refused for now keeps it. */
	answerLink: (accept: boolean) => Promise<void>;
	/** The leader lets a friend who asked to join in (`accept`), or not. */
	answerRequest: (steamId: string, accept: boolean) => Promise<boolean>;
	availability: PartyAvailability;
	/** True while the action with this key is on its way. */
	busy: (key: string) => boolean;
	/** Leaves the queue: a member alone, the leader for the whole party. */
	cancelQueue: () => Promise<boolean>;
	/** Copies the party code, making a party of one first when needed.
	 * Answers whether it is on the clipboard. */
	copyCode: () => Promise<boolean>;
	/** Copies the invite link, making a party of one first when needed. */
	copyInviteLink: () => Promise<string | null>;
	decline: (partyId: string) => Promise<boolean>;
	friends: PartyFriends;
	invite: (steamId: string, displayName: string) => Promise<boolean>;
	join: (target: PartyTarget) => Promise<boolean>;
	/**
	 * Joins the party of a typed code or a pasted invite link, and closes the
	 * sheet. Answers null when joined, else the words of the refusal
	 * (including the API's own, such as "No party has this code").
	 */
	joinByCode: (typed: string) => Promise<string | null>;
	/**
	 * Joins a Steam friend's party from the friends list. Their leader's
	 * invite mode may make it a request instead (matchmaking settings).
	 */
	joinFriend: (steamId: string, displayName: string) => Promise<boolean>;
	kick: (steamId: string) => Promise<boolean>;
	leave: () => Promise<boolean>;
	/** The code of an invite link this visit came with, waiting for a yes. */
	linkCode: string | null;
	openPanel: (panel: PartyPanel) => void;
	panel: PartyPanel;
	/**
	 * Sets the class the player shows as in the squad lineup (`scout` ...
	 * `spy`). Their own, in a party or alone; the answer carries it back as
	 * `me.playerClass` and on their place in the party.
	 */
	pickClass: (playerClass: string) => Promise<boolean>;
	promote: (steamId: string) => Promise<boolean>;
	/** A member is ready for the queue, or backs out (party-ready.ts). */
	setReady: (on: boolean) => Promise<boolean>;
	/** Starts the queue with the saved missions. Leader only. */
	queue: () => Promise<boolean>;
	/** The missions picked, with a change on screen before the API has it. */
	selection: QueueSelection;
	/** Sends a friend the invite link through Steam chat. */
	sendLink: (steamId: string) => Promise<void>;
	/** Picks missions. Saved after a short pause, so a run of clicks is one save. */
	setSelection: (selection: QueueSelection) => void;
	status: PartyStatus | null;
	/** Suggests a mission to the leader (`on`), or takes it back. */
	want: (entryId: string, on: boolean) => Promise<boolean>;
	/** Takes an invite back. A friend who accepted it just before stays. */
	withdraw: (steamId: string) => Promise<boolean>;
}
