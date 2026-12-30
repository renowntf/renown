import { isApplicationRole } from "@renown/game-data";
import type { Metadata } from "next";

import { ApplyScreen } from "@/components/apply/apply-screen";
import { SoloFrame } from "@/components/portal/solo-frame";
import { pageMeta } from "@/lib/site";

// Apply to be a moderator or a creator: each role's needs against the merc's
// real numbers, the form once all are met, and staff's answer
// (components/apply/apply-screen.tsx). The open role is in the address.

export const metadata: Metadata = pageMeta({
	description:
		"Apply to be a moderator or a creator on Renown. See what each role needs and how far you are.",
	path: "/apply",
	title: "Apply",
});

export default async function ApplyPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const { role } = await searchParams;
	return (
		<SoloFrame kicker="Mann Co. staff office" testId="apply-page">
			<ApplyScreen role={isApplicationRole(role) ? role : "mod"} />
		</SoloFrame>
	);
}
