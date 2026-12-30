"use client";

// The loading screen over the whole site while TF2 opens (launch.ts). The
// portal shows it for its screens, launch-screen.tsx for a page of its own.

import { findMapById } from "@renown/game-data";

import type { Launch } from "../launch";
import { mapHeroImage } from "../playlist-data";
import { LoadingScreen } from "./loading-screen";

export function LaunchOverlay({
	back,
	launch,
	onClose,
}: {
	/** The words on the way back, on a page that is not the lobby. */
	back?: string;
	launch: Launch;
	onClose: () => void;
}) {
	return (
		<div className="rn-launch">
			<LoadingScreen
				artKey={launch.artKey}
				back={back}
				card={{
					detail: findMapById(launch.mapId ?? "")?.label,
					kicker: launch.preview ? "Preview" : "Deploying",
					title:
						launch.entryTitle ||
						findMapById(launch.mapId ?? "")?.label ||
						"Your game",
				}}
				hint={
					launch.preview
						? "This is what you see while TF2 opens for a match."
						: `Nothing opened? Start Steam, or type "connect ${launch.connectAddress}" in the TF2 console.`
				}
				missionPhoto={mapHeroImage(launch.mapId ?? undefined)}
				onClose={onClose}
				status="Opening Team Fortress 2"
			/>
		</div>
	);
}
