"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/admin/admin-player-history").then(
			(module) => module.AdminPlayerHistoryPage
		),
	{ loading: () => null, ssr: false }
);

export default function Page() {
	return (
		<AdminPageFrame page="players">
			<Suspense fallback={null}>
				<Body />
			</Suspense>
		</AdminPageFrame>
	);
}
