"use client";

// The loading screen while TF2 opens, for a page outside the portal that has
// a Join of its own (/private, a shared mission's page). The portal shows it
// for its own screens (renown-portal.tsx). Without one of the two, a merc
// whose Steam is not running presses Join and is told nothing (#776).

import dynamic from "next/dynamic";

import { useLaunch } from "../launch";
import { warmLater } from "./warm-later";

const loadLaunch = () =>
	import("./launch-overlay").then((module) => module.LaunchOverlay);

const LaunchOverlay = dynamic(loadLaunch, { ssr: false });

warmLater(loadLaunch);

export function LaunchScreen() {
	const [launch, close] = useLaunch();
	return launch ? (
		<LaunchOverlay back="Back to the page" launch={launch} onClose={close} />
	) : null;
}
