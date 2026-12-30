"use client";

// The missions picked for the queue: a change shows at once and is saved at
// once, and the clicks right after it are one more save (lib/save-soon.ts).

import type { QueueSelection } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { saveSoon } from "@/lib/save-soon";

/** Checkbox changes are saved together after this pause. */
const SELECTION_SAVE_MS = 350;

/**
 * The pick on screen before the API has it (`draft`, null when saved),
 * `setSelection` for the checkboxes and `flushSelection` to save at once.
 * `flushSelection` answers false when the API refused the waiting pick, so
 * a queue start does not go ahead on the older pick the API still has.
 *
 * @param save Sends one pick to the API; true when the API took it.
 */
export function usePartySelection(
	save: (selection: QueueSelection) => Promise<boolean>
): {
	draft: QueueSelection | null;
	flushSelection: () => Promise<boolean>;
	setSelection: (selection: QueueSelection) => void;
} {
	const [draft, setDraft] = useState<QueueSelection | null>(null);

	const latestSave = useRef(save);
	useEffect(() => {
		latestSave.current = save;
	}, [save]);
	const [saver] = useState(() =>
		saveSoon<QueueSelection>({
			gapMs: SELECTION_SAVE_MS,
			pauseMs: SELECTION_SAVE_MS,
			send: async (selection) => {
				const saved = await latestSave.current(selection);
				// A newer pick made while this one was saving stays on screen. A
				// refused one goes too: the screen shows the pick the API has.
				setDraft((current) => (current === selection ? null : current));
				return saved;
			},
		})
	);

	const setSelection = useCallback(
		(selection: QueueSelection) => {
			setDraft(selection);
			saver.change(selection);
		},
		[saver]
	);

	// A pick that still waits when the page goes away is saved on the way out.
	useEffect(() => {
		const leaving = () => {
			if (document.visibilityState === "hidden") {
				void saver.flush();
			}
		};
		document.addEventListener("visibilitychange", leaving);
		return () => {
			document.removeEventListener("visibilitychange", leaving);
			void saver.flush();
		};
	}, [saver]);

	return { draft, flushSelection: saver.flush, setSelection };
}
