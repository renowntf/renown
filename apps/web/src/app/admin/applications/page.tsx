"use client";

import dynamic from "next/dynamic";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/admin/admin-applications").then(
			(module) => module.AdminApplicationsPage
		),
	{ loading: () => null, ssr: false }
);

export default function Page() {
	return (
		<AdminPageFrame page="applications">
			<Body />
		</AdminPageFrame>
	);
}
