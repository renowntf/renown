"use client";

// The global chat as the site keeps it (game-data chat.ts): the lines on
// screen, the reader's own standing and whether the panel is open. The
// lines are read once when the panel opens (GET /api/renown/chat) and then
// kept current by the event stream's topic `chat`; the reader's own topic
// `chat:me` says when an admin mutes them. Nothing is asked again on a timer.
// While the panel is closed the chat is not followed at all, so "in chat"
// on the live counts means mercs who have it open.

import {
	CHAT_EVENTS,
	CHAT_STANDING_EVENT,
	type ChatLine,
	type ChatMe,
	type ChatMute,
	type ChatPostRefusal,
	parseChatLine,
	parseChatMute,
} from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";

import { isRecord } from "@/lib/api-read";
import { Store } from "@/lib/shared-store";

import { postChat, readChat } from "./chat-api";
import {
	asksForChat,
	mergeChatLines,
	newestChatLines,
	withoutChatAsk,
	withoutChatLine,
} from "./chat-view";
import { followStream } from "./event-stream";

const STORE_KEY = "renown:chat";

/** The widths where the panel covers the page: the same line as chat/panel.css. */
const PHONE = "(max-width: 760px)";

export interface ChatState {
	/** Why the chat could not be read, when it could not. */
	error: string | null;
	hasOlder: boolean;
	lines: readonly ChatLine[];
	loadingOlder: boolean;
	me: ChatMe | null;
	/** The last try for older lines failed. */
	olderFailed: boolean;
	open: boolean;
	/** The line the next post answers. */
	replyTo: ChatLine | null;
	status: "idle" | "loading" | "ready" | "error";
}

const INITIAL: ChatState = {
	error: null,
	hasOlder: false,
	lines: [],
	loadingOlder: false,
	me: null,
	olderFailed: false,
	open: false,
	replyTo: null,
	status: "idle",
};

export const chatStore = new Store<ChatState>(INITIAL);
const store = chatStore;

/** Reads the newest lines again while the chat is followed. */
let readAgain: (() => void) | null = null;

function change(next: Partial<ChatState>): void {
	store.set({ ...store.get(), ...next });
}

function remember(open: boolean): void {
	try {
		window.localStorage.setItem(STORE_KEY, JSON.stringify({ open }));
	} catch {
		// Private mode: the panel opens closed next time.
	}
}

/** True when the panel was open the last time on this device. */
function wasOpen(): boolean {
	try {
		const saved: unknown = JSON.parse(
			window.localStorage.getItem(STORE_KEY) ?? "null"
		);
		return isRecord(saved) && saved.open === true;
	} catch {
		return false;
	}
}

async function load(signal: AbortSignal): Promise<void> {
	const before = store.get().lines;
	const answer = await readChat(null, signal);
	if (signal.aborted) {
		return;
	}
	if (!answer.ok) {
		const current = store.get();
		// A failed read keeps the lines already on screen.
		change(
			current.status === "ready" ? {} : { error: answer.error, status: "error" }
		);
		return;
	}
	const { hasOlder, lines: current, replyTo } = store.get();
	const page = answer.data.lines;
	const newest = newestChatLines({
		before,
		current,
		hadOlder: hasOlder,
		page,
		pageHasOlder: answer.data.hasOlder,
	});
	const start = page[0]?.id;
	const replyGone =
		replyTo !== null &&
		start !== undefined &&
		replyTo.id >= start &&
		!newest.lines.some((line) => line.id === replyTo.id);
	change({
		...newest,
		error: null,
		me: answer.data.me,
		replyTo: replyGone ? null : replyTo,
		status: "ready",
	});
}

/** Follows the chat while the panel is open. Returns how to stop. */
export function followChat(): () => void {
	const controller = new AbortController();
	let unfollowOwn: (() => void) | null = null;
	const reload = async () => {
		await load(controller.signal);
		// A merc who may write also hears about their own mute.
		if (store.get().me?.canPost && !unfollowOwn && !controller.signal.aborted) {
			unfollowOwn = followStream({
				onEvent(event) {
					const me = store.get().me;
					if (
						event.type === CHAT_STANDING_EVENT &&
						me &&
						isRecord(event.data)
					) {
						change({ me: { ...me, mute: parseChatMute(event.data.mute) } });
					}
				},
				topics: ["chat:me"],
			});
		}
	};
	const unfollow = followStream({
		onEvent(event) {
			const current = store.get();
			if (event.type === CHAT_EVENTS.line) {
				const line = parseChatLine(event.data);
				if (line) {
					change({ lines: mergeChatLines(current.lines, [line]) });
				}
			} else if (event.type === CHAT_EVENTS.removed && isRecord(event.data)) {
				const id = String(event.data.id);
				change({
					lines: withoutChatLine(current.lines, id),
					replyTo: current.replyTo?.id === id ? null : current.replyTo,
				});
			}
		},
		// What changed before the stream opened never comes as an event.
		onReady: () => void reload(),
		onReset: () => void reload(),
		topics: ["chat"],
	});
	const again = () => void reload();
	readAgain = again;
	change({ status: store.get().status === "ready" ? "ready" : "loading" });
	void reload();
	return () => {
		if (readAgain === again) {
			readAgain = null;
		}
		controller.abort();
		unfollow();
		unfollowOwn?.();
	};
}

export const chatActions = {
	async loadOlder(): Promise<void> {
		const current = store.get();
		const first = current.lines[0];
		if (!(first && current.hasOlder) || current.loadingOlder) {
			return;
		}
		change({ loadingOlder: true, olderFailed: false });
		const answer = await readChat(first.id);
		change({
			loadingOlder: false,
			olderFailed: !answer.ok,
			// A newer read may have replaced the list this page belongs above.
			...(answer.ok && store.get().lines[0]?.id === first.id
				? {
						hasOlder: answer.data.hasOlder,
						lines: mergeChatLines(store.get().lines, answer.data.lines),
					}
				: {}),
		});
	},
	/** Takes a deleted line off the list at once (the stream says so too). */
	removed(id: string): void {
		change({ lines: withoutChatLine(store.get().lines, id) });
	},
	replyTo(line: ChatLine | null): void {
		change({ replyTo: line });
	},
	/** Asks again after the chat could not be read. */
	retry(): void {
		if (store.get().status === "error" && readAgain) {
			change({ error: null, status: "loading" });
			readAgain();
		}
	},
	/** Posts a line. Null when it was taken, else why not. */
	async send(text: string): Promise<ChatPostRefusal | null> {
		const replyTo = store.get().replyTo?.id ?? null;
		const answer = await postChat({ replyTo, text });
		const current = store.get();
		if ("line" in answer) {
			change({
				lines: mergeChatLines(current.lines, [answer.line]),
				replyTo: null,
			});
			return null;
		}
		if (answer.refusal.reason === "muted") {
			chatActions.muted(answer.refusal.mute);
		}
		return answer.refusal;
	},
	/** A post, here or in the party chat, was refused for a mute. */
	muted(mute: ChatMute): void {
		const { me } = store.get();
		if (me) {
			change({ me: { ...me, mute } });
		}
	},
	setOpen(open: boolean): void {
		change({ open });
		remember(open);
	},
};

/**
 * The chat for the dock. `userId` is the signed-in account (null for a
 * guest): when it changes, the reader's standing is read again. `deepLink`
 * opens the panel for a link that asks for it (`/?chat=open`).
 */
export function useChat(userId: string | null, enabled: boolean): ChatState {
	const state = useSyncExternalStore(store.subscribe, store.get, () => INITIAL);
	// The panel as it was left on this device, or as a link asks for it.
	useEffect(() => {
		const asked = asksForChat(window.location.search);
		if (asked) {
			// Asked once: a reload or Back later does not open it again.
			window.history.replaceState(
				window.history.state,
				"",
				withoutChatAsk(window.location)
			);
		}
		// On a phone the panel covers the page, so it opens only when asked.
		const covers =
			typeof window.matchMedia === "function" &&
			window.matchMedia(PHONE).matches;
		if (asked || (wasOpen() && !covers)) {
			change({ open: true });
		}
	}, []);
	const { open } = state;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new account reads the chat again
	useEffect(() => {
		if (!(open && enabled)) {
			return;
		}
		return followChat();
	}, [open, enabled, userId]);
	return state;
}
