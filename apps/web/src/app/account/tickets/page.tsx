import type { Metadata } from "next";

import { SoloFrame } from "@/components/portal/solo-frame";
import { OwnTickets } from "@/components/support/own-tickets";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Your support tickets and what staff answered.",
	noIndex: true,
	path: "/account/tickets",
	title: "Your tickets",
});

export default function TicketsPage() {
	return (
		<SoloFrame kicker="Mann Co. support desk" testId="tickets-page">
			<OwnTickets />
		</SoloFrame>
	);
}
