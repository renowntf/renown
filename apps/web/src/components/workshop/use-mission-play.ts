"use client";

// What the start button on a shared mission's page shows, kept current: asked
// for on arrival, again on a timer while the page is in view, and after every
// change. The newest request wins, so a slow read never undoes a change on
// screen. The run itself is the API's, so a refresh shows the same one.

import type { PlayerMissionPlayAnswer } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import type { SteamFeature } from "@/lib/steam-required";

import { askAgainMs } from "./mission-play-words";
import { askMissionPlay } from "./workshop-api";

export interface MissionPlayDesk {
	answer: PlayerMissionPlayAnswer | null;
	/** A start or a stop is on its way. */
	busy: boolean;
	/** Starts or stops it; answers what went wrong, or null. */
	change: (change: "start" | "stop") => Promise<string | null>;
	/** The account has no Steam. */
	feature: SteamFeature | null;
	/** The API is from before missions could be started here. */
	missing: boolean;
	/** Why there is nothing to show yet. */
	problem: string | null;
	reload: () => void;
}

export function useMissionPlay(id: string): MissionPlayDesk {
	const [answer, setAnswer] = useState<PlayerMissionPlayAnswer | null>(null);
	const [busy, setBusy] = useState(false);
	const [feature, setFeature] = useState<SteamFeature | null>(null);
	const [missing, setMissing] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const newest = useRef(0);
	const changing = useRef(false);

	const ask = useCallback(
		async (change?: "start" | "stop") => {
			// A read during a change would only show what was there before it.
			if (changing.current) {
				return null;
			}
			newest.current += 1;
			const turn = newest.current;
			if (change) {
				changing.current = true;
				setBusy(true);
			}
			const result = await askMissionPlay(id, change);
			if (change) {
				changing.current = false;
				setBusy(false);
			}
			if (turn !== newest.current) {
				return null;
			}
			if (result.kind === "missing") {
				setMissing(true);
				return null;
			}
			if (result.kind === "problem") {
				setFeature(result.feature);
				setProblem(result.message);
				return result.message;
			}
			setAnswer(result.value);
			setFeature(null);
			setMissing(false);
			setProblem(null);
			return null;
		},
		[id]
	);

	const pause = askAgainMs(answer);
	useEffect(() => {
		const read = () => {
			if (document.visibilityState !== "hidden") {
				void ask();
			}
		};
		const timer = window.setInterval(read, pause);
		document.addEventListener("visibilitychange", read);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", read);
		};
	}, [ask, pause]);

	useEffect(() => {
		void ask();
		return () => {
			// An answer after the page is gone is nobody's.
			newest.current += 1;
			changing.current = false;
		};
	}, [ask]);

	return {
		answer,
		busy,
		change: ask,
		feature,
		missing,
		problem,
		reload: () => void ask(),
	};
}
