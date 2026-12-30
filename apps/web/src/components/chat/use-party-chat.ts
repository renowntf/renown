"use client";

// The party chat as the site keeps it (game-data party-chat.ts), next to the
// global chat (use-chat.ts): the party's lines, which room the panel shows
// and how many party lines came while the reader was not looking. While the
// merc is in a party of two or more, its lines are read once (GET
// /api/renown/chat/party) and then kept current by the party's own topic
// `party:<partyId>` of the event stream, panel open or not, so the Chat
// button can say a line came. Nothing is asked again on a timer.

import {
	type ChatLine,
	type ChatPostRefusal,
	PARTY_CHAT_EVENTS,
	parseChatLine,
} from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";

import { Store } from "@/lib/shared-store";

import { postPartyChat, readPartyChat } from "./chat-api";
import {
	isOwnLine,
	mergeChatLines,
	missedChatLines,
	newestChatLines,
} from "./chat-view";
import { followStream } from "./event-stream";
import { chatActions } from "./use-chat";

export type ChatRoom = "global" | "party";

const ROOM_KEY = "renown:chat-room";

export interface PartyChatState {
	error: string | null;
	hasOlder: boolean;
	lines: readonly ChatLine[];
	loadingOlder: boolean;
	/** The last try for older lines failed. */
	olderFailed: boolean;
	/** The party the lines are from; null while the merc is in none. */
	partyId: string | null;
	/** True while the page has no connection: the lines and the unread number
	 * stay as they were. */
	paused: boolean;
	/** The merc who reads them. */
	readerId: string | null;
	/** The room the panel shows while the merc is in a party. */
	room: ChatRoom;
	status: "idle" | "loading" | "ready" | "error";
	/** Lines by other members that came while the party room was not on
	 * screen, those of a time without a stream included. */
	unread: number;
}

const INITIAL: PartyChatState = {
	error: null,
	hasOlder: false,
	lines: [],
	loadingOlder: false,
	olderFailed: false,
	partyId: null,
	paused: false,
	readerId: null,
	room: "global",
	status: "idle",
	unread: 0,
};

export const partyChatStore = new Store<PartyChatState>(INITIAL);
const store = partyChatStore;

/** Reads the newest lines again while a party's chat is followed. */
let readAgain: (() => void) | null = null;

/** True while the party room is on screen, so a new line is read at once. */
let watching = false;

function change(next: Partial<PartyChatState>): void {
	store.set({ ...store.get(), ...next });
}

function savedRoom(): ChatRoom | null {
	try {
		const room = window.localStorage.getItem(ROOM_KEY);
		return room === "party" || room === "global" ? room : null;
	} catch {
		return null;
	}
}

async function load(
	partyId: string,
	steamId: string | null,
	signal: AbortSignal
): Promise<void> {
	const { lines: before, status } = store.get();
	const answer = await readPartyChat(null, signal);
	if (signal.aborted || store.get().partyId !== partyId) {
		return;
	}
	if (!answer.ok) {
		// A failed read keeps the lines already on screen.
		if (store.get().status !== "ready") {
			change({ error: answer.error, status: "error" });
		}
		return;
	}
	// The API already sees another party (or none): the party status on the
	// page catches up in a moment and follows the right one.
	const same = answer.data.partyId === partyId;
	const { hasOlder, lines: current, unread } = store.get();
	const next = same
		? newestChatLines({
				before,
				current,
				hadOlder: hasOlder,
				page: answer.data.lines,
				pageHasOlder: answer.data.hasOlder,
			})
		: { hasOlder: false, lines: [] };
	// The first read is what was said before. A later one, after the stream
	// was gone too long to resume, brings what the reader missed.
	const missed =
		status === "ready"
			? missedChatLines({ before, current, lines: next.lines, steamId })
			: 0;
	change({
		...next,
		error: null,
		status: "ready",
		unread: watching ? 0 : unread + missed,
	});
}

/**
 * Follows one party's chat as the merc `steamId`, whose own lines are never
 * unread. Returns how to stop.
 */
export function followPartyChat(
	partyId: string,
	steamId: string | null = null
): () => void {
	const controller = new AbortController();
	const again = () => void load(partyId, steamId, controller.signal);
	const unfollow = followStream({
		onEvent(event) {
			const line =
				event.type === PARTY_CHAT_EVENTS.line
					? parseChatLine(event.data)
					: null;
			const current = store.get();
			if (
				!line ||
				current.partyId !== partyId ||
				current.lines.some((one) => one.id === line.id)
			) {
				return;
			}
			change({
				lines: mergeChatLines(current.lines, [line]),
				unread: watching
					? 0
					: current.unread + (isOwnLine(line, steamId) ? 0 : 1),
			});
		},
		// What changed before the stream opened never comes as an event.
		onReady: again,
		onReset: again,
		topics: [`party:${partyId}`],
	});
	readAgain = again;
	change({ status: store.get().status === "ready" ? "ready" : "loading" });
	again();
	return () => {
		if (readAgain === again) {
			readAgain = null;
		}
		controller.abort();
		unfollow();
	};
}

/**
 * Keeps the chat of the party the merc is in now. Without a connection
 * nothing is followed and nothing is forgotten, so the first read after it
 * counts what the merc missed. Another party, none, or another reader starts
 * from nothing. Returns how to stop.
 */
export function keepPartyChat({
	enabled,
	partyId,
	steamId,
}: {
	enabled: boolean;
	partyId: string | null;
	steamId: string | null;
}): (() => void) | undefined {
	if (!enabled) {
		change({ paused: true });
		return;
	}
	const { partyId: kept, readerId, room } = store.get();
	change(
		kept === partyId && readerId === steamId
			? { paused: false }
			: { ...INITIAL, partyId, readerId: steamId, room }
	);
	return partyId ? followPartyChat(partyId, steamId) : undefined;
}

export const partyChatActions = {
	async loadOlder(): Promise<void> {
		const current = store.get();
		const first = current.lines[0];
		if (!(first && current.hasOlder) || current.loadingOlder) {
			return;
		}
		change({ loadingOlder: true, olderFailed: false });
		const answer = await readPartyChat(first.id);
		const same = answer.ok && answer.data.partyId === current.partyId;
		change({
			loadingOlder: false,
			olderFailed: !answer.ok && store.get().partyId === current.partyId,
			// A newer read may have replaced the list this page belongs above.
			...(answer.ok && same && store.get().lines[0]?.id === first.id
				? {
						hasOlder: answer.data.hasOlder,
						lines: mergeChatLines(store.get().lines, answer.data.lines),
					}
				: {}),
		});
	},
	/** Asks again after the party chat could not be read. */
	retry(): void {
		if (store.get().status === "error" && readAgain) {
			change({ error: null, status: "loading" });
			readAgain();
		}
	},
	/** Posts a line to the party. Null when it was taken, else why not. */
	async send(text: string): Promise<ChatPostRefusal | null> {
		const answer = await postPartyChat(text);
		if ("line" in answer) {
			change({ lines: mergeChatLines(store.get().lines, [answer.line]) });
			return null;
		}
		if (answer.refusal.reason === "muted") {
			chatActions.muted(answer.refusal.mute);
		}
		return answer.refusal;
	},
	setRoom(room: ChatRoom): void {
		change({ room, ...(room === "party" ? { unread: 0 } : {}) });
		try {
			window.localStorage.setItem(ROOM_KEY, room);
		} catch {
			// Private mode: the panel opens on the global chat next time.
		}
	},
};

/** The party the merc is in while it has two or more members, else null, as
 * the chat dock on every page follows it. Null without a connection too. */
export function usePartyId(): string | null {
	return useSyncExternalStore(
		store.subscribe,
		() => {
			const { partyId, paused } = store.get();
			return paused ? null : partyId;
		},
		() => null
	);
}

/**
 * The party chat for the dock. `partyId` is the merc's party while it has
 * two or more members, else null, `steamId` the merc's own. `open` says
 * whether the panel is open, `enabled` whether the page has a connection.
 */
export function usePartyChat(
	partyId: string | null,
	steamId: string | null,
	open: boolean,
	enabled: boolean
): PartyChatState {
	const state = useSyncExternalStore(store.subscribe, store.get, () => INITIAL);
	useEffect(() => {
		const room = savedRoom();
		if (room) {
			change({ room });
		}
	}, []);
	useEffect(
		() => keepPartyChat({ enabled, partyId, steamId }),
		[enabled, partyId, steamId]
	);
	// The party room on screen: what came is read.
	const looking = enabled && open && partyId !== null && state.room === "party";
	useEffect(() => {
		watching = looking;
		if (looking && store.get().unread > 0) {
			change({ unread: 0 });
		}
		// The first read may have failed long before the reader looks.
		if (looking) {
			partyChatActions.retry();
		}
		return () => {
			watching = false;
		};
	}, [looking]);
	return state;
}
