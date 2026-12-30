"use client";

// "Remind me" on the surge ticket: a notice in the bell 10 minutes before
// each event, for a signed-in merc. The lobby holds the state, not the
// ticket: the ticket is made anew when another mission is picked.

import { SURGE_NOTICE_MINUTES } from "@renown/game-data";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { switchSaver } from "@/lib/switch-save";

import { readRemind, saveRemind } from "./surge-remind-requests";

export interface SurgeRemind {
	onFlip: (next: boolean) => void;
	onRetry: () => void;
	/** The switch is being saved: it takes no press, and keeps the focus. */
	saving: boolean;
	state: boolean | "failed" | "loading";
}

/** `isWanted` is false for a guest, and while the lobby shows no event. */
export function useSurgeRemind(isWanted: boolean): SurgeRemind | null {
	const [state, setState] = useState<SurgeRemind["state"] | "none">("loading");
	const [saving, setSaving] = useState(false);
	const [tries, setTries] = useState(0);
	const [saveSwitch] = useState(() =>
		switchSaver<"remind">((now) => setSaving(now.size > 0))
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: each try asks again.
	useEffect(() => {
		if (!isWanted) {
			return;
		}
		const gone = new AbortController();
		setState("loading");
		void readRemind(gone.signal).then((saved) => {
			if (!gone.signal.aborted) {
				setState(saved ?? "failed");
			}
		});
		return () => gone.abort();
	}, [isWanted, tries]);

	if (!isWanted || state === "none") {
		return null;
	}

	async function flip(next: boolean) {
		const isSaved = await saveSwitch("remind", {
			next,
			read: async () => {
				const saved = await readRemind();
				return saved === "none" ? null : saved;
			},
			save: saveRemind,
			show: setState,
		});
		if (!isSaved) {
			toast.error("Your reminder was not saved. Please try again.");
		}
	}

	return {
		onFlip: (next) => void flip(next),
		onRetry: () => setTries((count) => count + 1),
		saving,
		state,
	};
}

export function RemindSwitch({
	remind: { onFlip, onRetry, saving, state },
}: {
	remind: SurgeRemind;
}) {
	if (state === "failed") {
		return (
			<div className="sg__remind" role="status">
				<span>Your reminder did not load.</span>
				<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
					Try again
				</button>
			</div>
		);
	}
	const isLoading = state === "loading";
	const isOn = state === true;
	return (
		<label className="rn-push__switch sg__remind">
			<span>
				Remind me
				<span className="sr-only">
					{` ${SURGE_NOTICE_MINUTES} minutes before each surge event`}
				</span>
				<small aria-hidden="true">{SURGE_NOTICE_MINUTES} min before</small>
			</span>
			<input
				aria-busy={isLoading || saving || undefined}
				aria-checked={isOn}
				aria-disabled={saving || undefined}
				checked={isOn}
				disabled={isLoading}
				onChange={(event) => onFlip(event.currentTarget.checked)}
				role="switch"
				type="checkbox"
			/>
			<span aria-hidden="true" className="rn-push__track" />
		</label>
	);
}
