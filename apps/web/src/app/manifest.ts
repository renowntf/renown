import type { MetadataRoute } from "next";

/** Lets the site be installed as an app, which then opens without a network. */
export default function manifest(): MetadataRoute.Manifest {
	return {
		background_color: "#1b1715",
		description:
			"Co-op Mann vs. Machine for Team Fortress 2. Four playlists on one schedule.",
		display: "standalone",
		// The Renown emblem. "maskable" ones sit on a dark square with
		// room to spare, so a phone can crop them to any shape.
		icons: [
			{
				purpose: "any",
				sizes: "192x192",
				src: "/icons/manifest-icon-192.png",
				type: "image/png",
			},
			{
				purpose: "any",
				sizes: "512x512",
				src: "/icons/manifest-icon-512.png",
				type: "image/png",
			},
			{
				purpose: "maskable",
				sizes: "192x192",
				src: "/icons/maskable-icon-192.png",
				type: "image/png",
			},
			{
				purpose: "maskable",
				sizes: "512x512",
				src: "/icons/maskable-icon-512.png",
				type: "image/png",
			},
		],
		id: "/",
		name: "renown.tf",
		short_name: "Renown",
		start_url: "/",
		theme_color: "#1b1715",
	};
}
