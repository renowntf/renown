"use client";

// The site's end of the live event stream (game-data events.ts): one
// Server-Sent Events connection per tab, shared by everything that follows a
// topic (the chat, the live counts). A feature calls `followStream` with its
// topics; the connection is opened for all the topics wanted together and
// opened again when that set changes, resuming after the last event it saw.
//
// It asks for nothing on a timer. The API pushes; this file only reconnects
// when the connection is refused or lost, and lets go of the stream while
// the tab is hidden for a while.

import { env } from "@renown/env/web";
import {
	EVENT_READY,
	EVENT_RESET,
	parseStreamEvent,
	type RenownStreamEvent,
} from "@renown/game-data";

/** A hidden tab keeps its stream this long, then lets it go. */
const HIDDEN_MS = 60_000;
/** The waits between tries after a refused or lost connection. */
const RETRY_MS = [1000, 3000, 10_000, 30_000] as const;

export interface StreamFollower {
	onEvent(event: RenownStreamEvent): void;
	/** The tab's first stream opened. What changed between a page's own read
	 * and this moment never comes as an event: read again if that matters. */
	onReady?(): void;
	/** The stream could not resume: what was shown may be stale, fetch again. */
	onReset?(): void;
	topics: readonly string[];
}

/** The topics every follower wants, sorted, as the `topics=` value. */
export function wantedTopics(followers: Iterable<StreamFollower>): string {
	const topics = new Set<string>();
	for (const follower of followers) {
		for (const topic of follower.topics) {
			topics.add(topic);
		}
	}
	return [...topics].sort().join(",");
}

/** The stream's address for some topics, resuming after `lastId`. */
export function streamUrl(
	base: string,
	topics: string,
	tab: string,
	lastId: string
): string {
	const url = new URL("/api/renown/events", base);
	url.searchParams.set("topics", topics);
	url.searchParams.set("tab", tab);
	if (lastId) {
		url.searchParams.set("lastEventId", lastId);
	}
	return url.toString();
}

/** How long to wait before try number `attempt` (from 0). */
export function retryDelay(attempt: number): number {
	return RETRY_MS[Math.min(Math.max(0, attempt), RETRY_MS.length - 1)] ?? 0;
}

/** A new id for this tab's stream, in the letters the API takes. */
export function newTabId(): string {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		""
	);
}

const followers = new Set<StreamFollower>();
let source: EventSource | null = null;
/** The topics of the open stream. */
let openTopics = "";
let lastId = "";
let attempts = 0;
let tabId = "";
let retryTimer: number | undefined;
let hiddenTimer: number | undefined;
let syncQueued = false;
let watching = false;

function close(): void {
	window.clearTimeout(retryTimer);
	source?.close();
	source = null;
	openTopics = "";
}

/** The stream as on a page that just opened. For tests. */
export function forgetStream(): void {
	close();
	lastId = "";
	attempts = 0;
}

function deliver(event: RenownStreamEvent): void {
	if (event.type === EVENT_READY) {
		attempts = 0;
		const data = event.data as { lastId?: unknown } | null;
		// A first stream has seen no event yet: resume from where it started.
		if (!lastId && typeof data?.lastId === "string") {
			lastId = data.lastId;
			for (const follower of [...followers]) {
				follower.onReady?.();
			}
		}
		return;
	}
	if (event.type === EVENT_RESET) {
		for (const follower of [...followers]) {
			follower.onReset?.();
		}
		return;
	}
	if (event.id) {
		lastId = event.id;
	}
	for (const follower of [...followers]) {
		if (follower.topics.includes(event.topic)) {
			follower.onEvent(event);
		}
	}
}

function open(topics: string): void {
	tabId ||= newTabId();
	const stream = new EventSource(
		streamUrl(env.NEXT_PUBLIC_SERVER_URL, topics, tabId, lastId),
		{ withCredentials: true }
	);
	source = stream;
	openTopics = topics;
	stream.onmessage = (message: MessageEvent<string>) => {
		const event = parseStreamEvent(message.data);
		if (event && source === stream) {
			deliver(event);
		}
	};
	stream.onerror = () => {
		// While it is CONNECTING the browser tries again by itself. CLOSED
		// means the API refused it (too many streams, an outage): try later.
		if (source !== stream || stream.readyState !== EventSource.CLOSED) {
			return;
		}
		close();
		retryTimer = window.setTimeout(sync, retryDelay(attempts));
		attempts += 1;
	};
}

/** Opens, reopens or closes the stream to match what is wanted now. */
function sync(): void {
	syncQueued = false;
	if (typeof window === "undefined" || typeof EventSource === "undefined") {
		return;
	}
	const wanted =
		document.visibilityState === "hidden" && source === null
			? ""
			: wantedTopics(followers);
	if (wanted === openTopics && (source !== null || wanted === "")) {
		return;
	}
	close();
	if (wanted) {
		open(wanted);
	}
}

/** One sync after every follower of this turn was added or removed. */
function queueSync(): void {
	if (!syncQueued) {
		syncQueued = true;
		queueMicrotask(sync);
	}
}

function onVisibility(): void {
	window.clearTimeout(hiddenTimer);
	if (document.visibilityState === "hidden") {
		hiddenTimer = window.setTimeout(close, HIDDEN_MS);
		return;
	}
	attempts = 0;
	sync();
}

/** Follows some topics until the returned function is called. */
export function followStream(follower: StreamFollower): () => void {
	followers.add(follower);
	if (!watching && typeof document !== "undefined") {
		watching = true;
		document.addEventListener("visibilitychange", onVisibility);
	}
	queueSync();
	return () => {
		followers.delete(follower);
		queueSync();
	};
}
