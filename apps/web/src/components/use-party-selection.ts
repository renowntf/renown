"use client";

// The missions picked for the queue: a change shows at once and is saved
// after a short pause, so a run of clicks is one save. Leaving the page saves
// at once.

import type { QueueSelection } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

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
	const pendingSave = useRef<{
		selection: QueueSelection;
		timer: number;
	} | null>(null);

	const saveSelection = useCallback(
		async (selection: QueueSelection) => {
			const saved = await save(selection);
			// A newer pick made while this one was saving stays on screen. A
			// refused one goes too: the screen shows the pick the API has.
			setDraft((current) => (current === selection ? null : current));
			return saved;
		},
		[save]
	);

	const flushSelection = useCallback(async () => {
		const pending = pendingSave.current;
		if (!pending) {
			return true;
		}
		window.clearTimeout(pending.timer);
		pendingSave.current = null;
		return await saveSelection(pending.selection);
	}, [saveSelection]);

	const setSelection = useCallback(
		(selection: QueueSelection) => {
			setDraft(selection);
			if (pendingSave.current) {
				window.clearTimeout(pendingSave.current.timer);
			}
			pendingSave.current = {
				selection,
				timer: window.setTimeout(() => {
					void flushSelection();
				}, SELECTION_SAVE_MS),
			};
		},
		[flushSelection]
	);

	// A pick made just before the page goes away is saved on the way out.
	const flush = useRef(flushSelection);
	useEffect(() => {
		flush.current = flushSelection;
	}, [flushSelection]);
	useEffect(() => {
		const leaving = () => {
			if (document.visibilityState === "hidden") {
				void flush.current();
			}
		};
		document.addEventListener("visibilitychange", leaving);
		return () => {
			document.removeEventListener("visibilitychange", leaving);
			void flush.current();
		};
	}, []);

	return { draft, flushSelection, setSelection };
}
