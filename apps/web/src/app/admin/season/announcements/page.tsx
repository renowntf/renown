"use client";

import dynamic from "next/dynamic";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/notifications/admin-announcements").then(
			(module) => module.AdminAnnouncements
		),
	{ loading: () => null, ssr: false }
);

export default function Page() {
	return (
		<AdminPageFrame page="announcements">
			<Body />
		</AdminPageFrame>
	);
}
