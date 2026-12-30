"use client";

// What /private shows, kept current: asked for on arrival, again on a timer
// while the page is in view, and after every change. The newest request wins,
// so a slow read never undoes a change on screen.

import type { PrivateServerAnswer } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import type { SteamFeature } from "@/lib/steam-required";

import {
	askPrivateServer,
	type PrivateServerChange,
} from "./private-server-api";
import { askAgainMs, goneWords } from "./private-server-words";

export interface PrivateServerDesk {
	answer: PrivateServerAnswer | null;
	/** A change is on its way. */
	busy: boolean;
	/** Makes a change; answers what went wrong, or null. */
	change: (change: PrivateServerChange) => Promise<string | null>;
	/** The account has no Steam. */
	feature: SteamFeature | null;
	/** Something the host should know, such as a server that went away. */
	note: string | null;
	/** Why there is nothing to show yet. */
	problem: string | null;
	reload: () => void;
}

export function usePrivateServer(): PrivateServerDesk {
	const [answer, setAnswer] = useState<PrivateServerAnswer | null>(null);
	const [busy, setBusy] = useState(false);
	const [feature, setFeature] = useState<SteamFeature | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const shown = useRef<PrivateServerAnswer | null>(null);
	const newest = useRef(0);
	const changing = useRef(false);

	const ask = useCallback(async (change?: PrivateServerChange) => {
		// A read during a change would only show what was there before it.
		if (changing.current) {
			return null;
		}
		newest.current += 1;
		const turn = newest.current;
		if (change) {
			changing.current = true;
			setBusy(true);
			setNote(null);
		}
		const result = await askPrivateServer(change);
		if (change) {
			changing.current = false;
			setBusy(false);
		}
		if (turn !== newest.current) {
			return null;
		}
		if (!result.ok) {
			setFeature(result.feature);
			setProblem(result.error);
			return result.error;
		}
		const gone = goneWords(
			shown.current?.server ?? null,
			result.data,
			change?.path === "/close"
		);
		if (gone) {
			setNote(gone);
		}
		shown.current = result.data;
		setAnswer(result.data);
		setFeature(null);
		setProblem(null);
		return null;
	}, []);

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
		note,
		problem,
		reload: () => void ask(),
	};
}
