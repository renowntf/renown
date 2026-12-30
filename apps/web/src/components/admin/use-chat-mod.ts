"use client";

// The moderation answer (GET /api/renown/chat/mod, game-data
// chat-moderation.ts) for the Reports, Muted and Staff log pages, and the way
// to act on it: one action at a time, and after each, a refused one too, the
// list and the counts of the side menu are read again.

import type { ChatModAnswer } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { type ChatResult, readChatMod } from "../chat/chat-api";
import { useDesk } from "./admin-desk";
import { useRefreshTurn } from "./admin-refresh";
import { onePress } from "./one-press";

export interface ChatMod {
	/** An action runs: the buttons of the rows are off. */
	busy: boolean;
	/** The last read failed; `view` is then the answer from before it. */
	failed: boolean;
	/** What the last action did, or why it did not. */
	message: string;
	reload: () => void;
	run: (action: () => Promise<ChatResult<unknown>>, done: string) => void;
	/** Takes an answer an action brought with it. */
	take: (view: ChatModAnswer, done: string) => void;
	view: ChatModAnswer | null;
}

export function useChatMod(): ChatMod {
	const turn = useRefreshTurn();
	const { refresh } = useDesk();
	const [view, setView] = useState<ChatModAnswer | null>(null);
	const [failed, setFailed] = useState(false);
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const [press] = useState(() => onePress(setBusy));

	const load = useCallback(async (signal?: AbortSignal) => {
		const answer = await readChatMod(signal);
		if (signal?.aborted) {
			return;
		}
		if (answer.ok) {
			setView(answer.data);
		}
		setFailed(!answer.ok);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads again
	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load, turn]);

	return {
		busy,
		failed,
		message,
		reload: () => {
			setFailed(false);
			void load();
		},
		run: (action, done) =>
			void press(action, {
				done,
				read: () => {
					refresh();
					return load();
				},
				say: setMessage,
			}),
		take: (next, done) => {
			setView(next);
			setFailed(false);
			setMessage(done);
			refresh();
		},
		view,
	};
}
