"use client";

import dynamic from "next/dynamic";
import { notFound, useParams } from "next/navigation";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";
import { ticketNumber } from "@/components/support/ticket-number";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/admin/admin-ticket").then(
			(module) => module.AdminTicket
		),
	{ loading: () => null, ssr: false }
);

export default function Page() {
	const number = ticketNumber(useParams().number);
	if (number === null) {
		notFound();
	}
	return (
		<AdminPageFrame page="tickets">
			<Body number={number} />
		</AdminPageFrame>
	);
}
