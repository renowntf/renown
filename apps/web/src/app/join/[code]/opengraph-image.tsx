import { CHECK_IN_XP, EARLY_REWARDS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { loadCallUpSender } from "@/lib/share-data";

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
	const sender = CALL_UP_CODE.test(code) ? await loadCallUpSender(code) : null;
	return ogCard({
		kicker: "Call-up notice",
		lines: [
			sender
				? `${sender.name} wants you in their squad. Enlist with Steam to report for duty.`
				: "A friend wants you in their squad. Enlist with Steam to report for duty.",
		],
		stamp: "Report for duty",
		stats: [
			...(sender && sender.number > 0
				? [{ label: "Sent by recruit", value: `#${sender.number}` }]
				: []),
			{ label: "Daily punch-in", value: `+${CHECK_IN_XP} XP` },
			{ label: "Opening-day rewards", value: String(EARLY_REWARDS.length) },
		],
		title: sender ? `${sender.name} called you up` : "You've been called up",
	});
}
