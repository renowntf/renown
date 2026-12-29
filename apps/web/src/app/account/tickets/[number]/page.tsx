import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SoloFrame } from "@/components/portal/solo-frame";
import { OwnTicket } from "@/components/support/own-tickets";
import { ticketNumber } from "@/components/support/ticket-number";

// One support ticket of the signed-in player. A notification of a staff
// answer opens it. The page draws the same for every number: only the read in
// the browser knows whose ticket it is.

export const metadata: Metadata = {
	description: "One of your support tickets and what staff answered.",
	robots: { follow: false, index: false },
	title: "Your ticket",
};

export default async function TicketPage({
	params,
}: {
	params: Promise<{ number: string }>;
}) {
	const number = ticketNumber((await params).number);
	if (number === null) {
		notFound();
	}
	return (
		<SoloFrame kicker="Mann Co. support desk" testId="ticket-page">
			<OwnTicket number={number} />
		</SoloFrame>
	);
}
