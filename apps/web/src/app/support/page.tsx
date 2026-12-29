import type { Metadata } from "next";

import { SoloFrame } from "@/components/portal/solo-frame";
import { SupportChat } from "@/components/support/support-chat";
import { pageMeta } from "@/lib/site";
import { SUPPORT_HREF } from "@/lib/site-links";

// Chat with support: a player's support ticket, shown live
// (components/support/support-chat.tsx).

export const metadata: Metadata = pageMeta({
	description: "Write with the people who run Renown and read their answers.",
	noIndex: true,
	path: SUPPORT_HREF,
	title: "Chat with support",
});

export default function SupportPage() {
	return (
		<SoloFrame kicker="Mann Co. support desk" testId="support-page">
			<SupportChat />
		</SoloFrame>
	);
}
