"use client";

// The moment a merc leaves the site for the game: the sound, the note, the
// steam:// link that opens TF2 on the server, and the loading screen the
// frame shows over the site while it opens (shell/loading-screen.tsx). Play,
// the queue's Join and "Rejoin your team" all leave through here.

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { playSound } from "./sound";

export interface Launch {
	/** The loading art to show instead of the equipped one (a preview). */
	artKey?: string;
	connectAddress: string;
	/** The mission, when the site knows which one the server runs. */
	entryTitle?: string | null;
	/** The server's name: "Missions | Chicago". */
	label: string;
	/** The map, for the loading art that shows the site. */
	mapId?: string | null;
	/** True for a look at the loading screen from the picker: nothing opens. */
	preview?: boolean;
	verb?: "join" | "rejoin";
}

/** Sent on window with the Launch as its detail; the music listens too. */
export const LAUNCH_EVENT = "renown:launch";
const EVENT = LAUNCH_EVENT;
/** How long the loading screen stays if nobody closes it. */
const SHOWN_MS = 15_000;
const PREVIEW_MS = 4000;

/** Opens TF2 on a server and puts the loading screen over the site. */
export function launchGame(launch: Launch) {
	playSound("join", { background: !launch.preview });
	window.dispatchEvent(new CustomEvent<Launch>(EVENT, { detail: launch }));
	if (launch.preview) {
		return;
	}
	toast.success(
		`Opening TF2 to ${launch.verb === "rejoin" ? "rejoin" : "join"} ${launch.label}`
	);
	window.location.href = `steam://connect/${launch.connectAddress}`;
}

/** The launch on screen now, and the way to close its loading screen. */
export function useLaunch(): [Launch | null, () => void] {
	const [launch, setLaunch] = useState<Launch | null>(null);
	useEffect(() => {
		function onLaunch(event: Event) {
			setLaunch((event as CustomEvent<Launch>).detail);
		}
		window.addEventListener(EVENT, onLaunch);
		return () => window.removeEventListener(EVENT, onLaunch);
	}, []);
	useEffect(() => {
		if (!launch) {
			return;
		}
		const timer = window.setTimeout(
			() => setLaunch(null),
			launch.preview ? PREVIEW_MS : SHOWN_MS
		);
		return () => window.clearTimeout(timer);
	}, [launch]);
	return [launch, () => setLaunch(null)];
}
