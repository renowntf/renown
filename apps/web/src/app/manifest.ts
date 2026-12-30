import { PLAY_PATH } from "@renown/game-data";
import type { MetadataRoute } from "next";

import { versioned } from "@/lib/build-id";
import { boardPageOpen } from "@/lib/records-gate";
import { loadSeasonName } from "@/lib/season-name-load";

/** Rebuilt every minute: the Records shortcut is there only while a board
 *  on Records has rows (lib/records-gate.ts). */
export const revalidate = 60;

/** Lets the site be installed as an app, which then opens without a network. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
	const [open, season] = await Promise.all([
		boardPageOpen("records"),
		loadSeasonName(),
	]);
	return {
		background_color: "#1b1715",
		categories: ["games", "entertainment"],
		description:
			"Co-op Mann vs. Machine for Team Fortress 2. Missions, endless Expeditions, the Gauntlet and more on one schedule.",
		display: "standalone",
		// The Renown emblem, with the build in each URL (src/lib/build-id.ts),
		// so an installed app picks up a new one. "maskable" ones sit on a dark square with
		// room to spare, so a phone can crop them to any shape.
		icons: [
			{
				purpose: "any",
				sizes: "192x192",
				src: versioned("/icons/manifest-icon-192.png"),
				type: "image/png",
			},
			{
				purpose: "any",
				sizes: "512x512",
				src: versioned("/icons/manifest-icon-512.png"),
				type: "image/png",
			},
			{
				purpose: "maskable",
				sizes: "192x192",
				src: versioned("/icons/maskable-icon-192.png"),
				type: "image/png",
			},
			{
				purpose: "maskable",
				sizes: "512x512",
				src: versioned("/icons/maskable-icon-512.png"),
				type: "image/png",
			},
		],
		id: "/",
		name: "Renown",
		short_name: "Renown",
		// Held down on the app icon: straight to a screen. There are no
		// screenshots in public/ yet, so the manifest lists none.
		shortcuts: [
			{ name: "Play", short_name: "Play", url: PLAY_PATH },
			...(open
				? [{ name: "Records", short_name: "Records", url: "/records" }]
				: []),
			{ name: "Contracts", short_name: "Contracts", url: "/contracts" },
			{
				name: `Enlist for ${season}`,
				short_name: "Enlist",
				url: "/enlist",
			},
		],
		start_url: "/",
		theme_color: "#1b1715",
	};
}
