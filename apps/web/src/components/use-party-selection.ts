"use client";

// The missions picked for the queue: a change shows at once and is saved
// after a short pause, so a run of clicks is one save.

import type { QueueSelection } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

/** Checkbox changes are saved together after this pause. */
const SELECTION_SAVE_MS = 350;

/**
 * The pick on screen before the API has it (`draft`, null when saved),
 * `setSelection` for the checkboxes and `flushSelection` to save at once.
 *
 * @param save Sends one pick to the API.
 */
export function usePartySelection(
	save: (selection: QueueSelection) => Promise<unknown>
): {
	draft: QueueSelection | null;
	flushSelection: () => Promise<void>;
	setSelection: (selection: QueueSelection) => void;
} {
	const [draft, setDraft] = useState<QueueSelection | null>(null);
	const pendingSave = useRef<{
		selection: QueueSelection;
		timer: number;
	} | null>(null);

	const saveSelection = useCallback(
		async (selection: QueueSelection) => {
			await save(selection);
			// A newer pick made while this one was saving stays on screen.
			setDraft((current) => (current === selection ? null : current));
		},
		[save]
	);

	const flushSelection = useCallback(async () => {
		const pending = pendingSave.current;
		if (!pending) {
			return;
		}
		window.clearTimeout(pending.timer);
		pendingSave.current = null;
		await saveSelection(pending.selection);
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

	useEffect(
		() => () => {
			if (pendingSave.current) {
				window.clearTimeout(pendingSave.current.timer);
			}
		},
		[]
	);

	return { draft, flushSelection, setSelection };
}
