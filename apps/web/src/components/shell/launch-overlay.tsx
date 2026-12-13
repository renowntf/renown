"use client";

// The loading screen over the whole site while TF2 opens (launch.ts).

import { findMapById } from "@renown/game-data";

import type { Launch } from "../launch";
import { mapHeroImage } from "../playlist-data";
import { LoadingScreen } from "./loading-screen";

export function LaunchOverlay({
	launch,
	onClose,
}: {
	launch: Launch;
	onClose: () => void;
}) {
	return (
		<div className="rn-launch">
			<LoadingScreen
				artKey={launch.artKey}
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
