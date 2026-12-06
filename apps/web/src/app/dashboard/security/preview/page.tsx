import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SecuritySheet } from "@/components/security/security-sheet";
import { pageMeta } from "@/lib/site";

import { SecurityPreview } from "./security-preview";

export const metadata: Metadata = pageMeta({
	description: "Development preview of the security sections.",
	noIndex: true,
	path: "/dashboard/security/preview",
	title: "Security preview",
});

/**
 * Development only: the security sections with example data. 404 in
 * production. `?account=steam` shows a Steam-only account (no email, no
 * password).
 */
export default async function SecurityPreviewPage({
	searchParams,
}: {
	searchParams: Promise<{ account?: string }>;
}) {
	if (process.env.NODE_ENV === "production") {
		notFound();
	}
	const { account } = await searchParams;
	return (
		<SecuritySheet>
			<SecurityPreview steamOnly={account === "steam"} />
		</SecuritySheet>
	);
}
