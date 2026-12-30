import { CHECK_IN_XP, EARLY_REWARDS } from "@renown/game-data";

import { callUpWords } from "@/lib/call-up-words";
import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { loadCallUpSender, loadPlayOpen } from "@/lib/share-data";

export const alt = "You've been called up for Renown";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const CALL_UP_CODE = /^[A-Za-z0-9-]{3,32}$/;

export default async function Image({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	const [sender, open] = await Promise.all([
		CALL_UP_CODE.test(code) ? loadCallUpSender(code) : null,
		loadPlayOpen(),
	]);
	const words = callUpWords(open, sender?.name ?? null);
	return ogCard({
		kicker: "Call-up notice",
		lines: [words.card],
		stamp: "Report for duty",
		stats: [
			...(sender && sender.number > 0
				? [{ label: "Sent by recruit", value: `#${sender.number}` }]
				: []),
			// The punch-in and the opening-day rewards end when play opens.
			...(open
				? []
				: [
						{ label: "Daily punch-in", value: `+${CHECK_IN_XP} XP` },
						{
							label: "Opening-day rewards",
							value: String(EARLY_REWARDS.length),
						},
					]),
		],
		title: words.title,
	});
}
