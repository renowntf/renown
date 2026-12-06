import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { SecuritySheet } from "@/components/security/security-sheet";
import { authClient } from "@/lib/auth-client";
import { wiredSecurityPage } from "@/lib/security-settings";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Two-step sign-in, passkeys, devices, email and password.",
	noIndex: true,
	path: "/dashboard/security",
	title: "Security",
});

export default async function SecurityPage() {
	const Wired = wiredSecurityPage;
	if (!Wired) {
		notFound();
	}
	const session = await authClient.getSession({
		fetchOptions: { headers: await headers(), throw: true },
	});
	if (!session?.user) {
		redirect("/login");
	}
	return (
		<SecuritySheet>
			<Wired />
		</SecuritySheet>
	);
}
