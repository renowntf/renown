"use client";

import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminPageFrame } from "@/components/admin/admin-staff-context";
import { TRADING_LIVE } from "@/components/trading-live";

// Fetched only once the portal's gate opened (app/admin/layout.tsx).
const Body = dynamic(
	() =>
		import("@/components/admin/admin-trades").then(
			(module) => module.AdminTradesPage
		),
	{ loading: () => null, ssr: false }
);

export default function Page() {
	if (!TRADING_LIVE) {
		notFound();
	}
	return (
		<AdminPageFrame page="trades" refresh>
			<Suspense fallback={null}>
				<Body />
			</Suspense>
		</AdminPageFrame>
	);
}
