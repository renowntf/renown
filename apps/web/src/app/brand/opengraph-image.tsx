import {
	BADGES,
	COLOURS,
	LOCKUPS,
	MARKS,
} from "@/components/brand/brand-facts";
import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt =
	"The Renown brand kit: logos, badges and colours to download";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		kicker: "Brand kit",
		lines: [
			"Every Renown logo as SVG and PNG, for videos, streams and articles.",
		],
		stats: [
			{
				label: "Logos",
				value: String(MARKS.length + BADGES.length + LOCKUPS.length),
			},
			{ label: "Colours", value: String(COLOURS.length) },
			{ label: "Price", value: "Free" },
		],
		title: "Logos and colours",
	});
}
