import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "A Renown locker: hats, paints, titles and frames";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		kicker: "Locker",
		lines: [
			"Hats, paints, titles, frames and effects, earned with metal from play.",
			"Nothing in here changes a fight.",
		],
		title: "Dress the merc",
	});
}
