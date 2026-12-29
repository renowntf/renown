"use client";

import dynamic from "next/dynamic";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/admin/admin-tickets").then(
			(module) => module.AdminTickets
		),
	{ loading: () => null, ssr: false }
);

export default function Page() {
	return (
		<AdminPageFrame page="tickets" refresh>
			<Body />
		</AdminPageFrame>
	);
}
