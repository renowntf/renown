"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/admin/admin-players").then(
			(module) => module.AdminPlayersPage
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
