"use client";

// One read that stays current: it reads once, and again each time the event
// stream says a ticket changed (game-data TICKET_EVENT). The event carries a
// number and no text, so what is on the page always comes from a read the
// API checked. Nothing is asked on a timer.

import { parseTicketEvent, TICKET_EVENT } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ChatResult } from "../chat/chat-api";
import { followStream } from "../chat/event-stream";

/**
 * Runs `load` one at a time. Asked again while one runs, it runs once more
 * after it, however often it was asked: an account with two topics hears of
 * each change twice. The promise ends when the last run did.
 */
export function oneAtATime(load: () => Promise<void>): () => Promise<void> {
	let running: Promise<void> | null = null;
	let again = false;
	const run = async () => {
		do {
			again = false;
			await load();
		} while (again);
		running = null;
	};
	return () => {
		if (running) {
			again = true;
			return running;
		}
		running = run();
		return running;
	};
}

export interface LiveRead<T> {
	data: T | null;
	/** Why the last read failed. `data` keeps the read before it. */
	error: { status: number; text: string } | null;
	reload: () => Promise<void>;
}

/**
 * `read` is the same function for as long as it asks for the same thing (a
 * module function or a useCallback); null reads nothing. `number` narrows
 * the events to one ticket.
 */
export function useLiveRead<T>(
	read: ((signal: AbortSignal) => Promise<ChatResult<T>>) | null,
	topic: "support:me" | "tickets",
	number: number | null = null
): LiveRead<T> {
	const [data, setData] = useState<T | null>(null);
	const [error, setError] = useState<LiveRead<T>["error"]>(null);
	const again = useRef<(() => Promise<void>) | null>(null);

	useEffect(() => {
		setData(null);
		setError(null);
		if (!read) {
			return;
		}
		const { abort, signal } = abortable();
		const load = oneAtATime(async () => {
			const answer = await read(signal);
			if (signal.aborted) {
				return;
			}
			if (answer.ok) {
				setData(answer.data);
				setError(null);
			} else {
				setError({ status: answer.status, text: answer.error });
			}
		});
		const reread = () => void load();
		again.current = load;
		const unfollow = followStream({
			onEvent(event) {
				const changed =
					event.type === TICKET_EVENT ? parseTicketEvent(event.data) : null;
				if (changed && (number === null || changed.number === number)) {
					reread();
				}
			},
			// What changed before the stream opened never comes as an event.
			onReady: reread,
			onReset: reread,
			topics: [topic],
		});
		// A phone that slept, or a network that was gone: look once on return.
		const onVisible = () => {
			if (document.visibilityState === "visible") {
				reread();
			}
		};
		document.addEventListener("visibilitychange", onVisible);
		reread();
		return () => {
			abort();
			again.current = null;
			unfollow();
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [number, read, topic]);

	const reload = useCallback(async () => {
		await again.current?.();
	}, []);
	return { data, error, reload };
}

function abortable() {
	const controller = new AbortController();
	return { abort: () => controller.abort(), signal: controller.signal };
}
