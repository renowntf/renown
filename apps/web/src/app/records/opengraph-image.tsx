import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

// The records hub. Boards, runs, mercs and maps below it have their own cards.

export const alt = "Renown records: the fastest Mann vs. Machine clears";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		art: "/assets/maps/mvm_mannworks.png",
		kicker: "Records office",
		lines: [
			"World records, season records and personal bests for every timed mission.",
		],
		title: "Beat the clock",
	});
}
